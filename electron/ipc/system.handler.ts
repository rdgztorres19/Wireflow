import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { connectionManager } from '../services/connection-manager/connection-manager.service';
import type { Platform, ToolCheck, ProcessDetail } from '../../shared/types';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { Client as SSHClient } from 'ssh2';
import { readFileSync } from 'node:fs';

const execAsync = promisify(exec);

export function registerSystemHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_PLATFORM, (): Platform => {
    return process.platform as Platform;
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_CHECK_TOOLS, async (): Promise<ToolCheck> => {
    const check = async (cmd: string): Promise<boolean> => {
      try {
        await execAsync(`which ${cmd} 2>/dev/null || where ${cmd} 2>nul`);
        return true;
      } catch {
        return false;
      }
    };

    const [tcpdump, tshark, pktmon, netsh] = await Promise.all([
      check('tcpdump'),
      check('tshark'),
      check('pktmon'),
      check('netsh'),
    ]);

    return { tcpdump, tshark, pktmon, netsh };
  });

  ipcMain.handle(
    IPC_CHANNELS.SYSTEM_PROCESS_INFO,
    async (_event, pid: number, machineId: string): Promise<ProcessDetail | null> => {
      try {
        const connection = connectionManager.getConnection(machineId);
        if (!connection) return null;

        if (connection.type === 'local') {
          return await getLocalProcessInfo(pid);
        } else {
          return await getRemoteProcessInfo(pid, connection);
        }
      } catch {
        return null;
      }
    },
  );
}

async function getLocalProcessInfo(pid: number): Promise<ProcessDetail | null> {
  const platform = process.platform;

  if (platform === 'darwin') {
    return getProcessInfoDarwin(pid, (cmd) => execAsync(cmd, { timeout: 5000 }).then((r) => r.stdout));
  }
  return getProcessInfoLinux(pid, (cmd) => execAsync(cmd, { timeout: 5000 }).then((r) => r.stdout));
}

async function getRemoteProcessInfo(pid: number, connection: any): Promise<ProcessDetail | null> {
  const execRemote = (cmd: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const client = new SSHClient();
      const config: Record<string, unknown> = {
        host: connection.host,
        port: connection.port || 22,
        username: connection.username,
        readyTimeout: 5000,
      };

      if (connection.authMethod === 'password' && connection.password) {
        config.password = connection.password;
      } else if (connection.authMethod === 'key' && connection.keyPath) {
        const keyPath = connection.keyPath.replace(/^~/, process.env.HOME || '');
        config.privateKey = readFileSync(keyPath);
      }

      client.on('ready', () => {
        client.exec(cmd, (err, stream) => {
          if (err) { client.end(); reject(err); return; }
          let out = '';
          stream.on('data', (data: Buffer) => out += data.toString());
          stream.on('close', () => { client.end(); resolve(out); });
        });
      });
      client.on('error', reject);
      client.connect(config);
    });
  };

  // Remote is always Linux
  return getProcessInfoLinux(pid, execRemote);
}

async function getProcessInfoLinux(pid: number, run: (cmd: string) => Promise<string>): Promise<ProcessDetail | null> {
  const [psOut, cwdOut, portsOut, childrenOut, envOut] = await Promise.all([
    run(`ps -p ${pid} -o pid,ppid,user,%cpu,%mem,nlwp,lstart,args --no-headers 2>/dev/null`).catch(() => ''),
    run(`readlink -f /proc/${pid}/cwd 2>/dev/null`).catch(() => ''),
    run(`ss -tlnp 2>/dev/null | grep "pid=${pid}" || true`).catch(() => ''),
    run(`ps --ppid ${pid} -o pid,comm,args --no-headers 2>/dev/null`).catch(() => ''),
    run(`cat /proc/${pid}/environ 2>/dev/null | tr '\\0' '\\n' | head -20`).catch(() => ''),
  ]);

  if (!psOut.trim()) return null;

  const parts = psOut.trim().split(/\s+/);
  const ppid = parseInt(parts[1], 10);
  const user = parts[2];
  const cpu = parts[3];
  const mem = parts[4];
  const threads = parseInt(parts[5], 10) || 0;
  // lstart is like "Mon Mar 31 10:00:00 2026" - 5 parts
  const startTime = parts.slice(6, 11).join(' ');
  const cmdline = parts.slice(11).join(' ');
  const name = cmdline.split('/').pop()?.split(' ')[0] || parts[11] || 'unknown';

  // Parse ports
  const ports: Array<{ port: number; state: string }> = [];
  for (const line of portsOut.split('\n')) {
    const portMatch = line.match(/:(\d+)\s/);
    if (portMatch) ports.push({ port: parseInt(portMatch[1], 10), state: 'LISTEN' });
  }

  // Parse children
  const children: Array<{ pid: number; name: string; cmdline: string }> = [];
  for (const line of childrenOut.split('\n')) {
    const cParts = line.trim().split(/\s+/);
    if (cParts.length >= 2) {
      children.push({ pid: parseInt(cParts[0], 10), name: cParts[1], cmdline: cParts.slice(2).join(' ') });
    }
  }

  // Parse env vars (NODE_ENV, PORT, etc)
  const env: Record<string, string> = {};
  const interestingVars = ['NODE_ENV', 'PORT', 'HOST', 'DATABASE_URL', 'REDIS_URL', 'API_URL', 'SERVICE_NAME', 'npm_package_name', 'npm_package_version', 'PWD'];
  for (const line of envOut.split('\n')) {
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0) {
      const key = line.substring(0, eqIdx);
      if (interestingVars.includes(key)) {
        env[key] = line.substring(eqIdx + 1);
      }
    }
  }

  // Get parent name
  let parentName = '';
  try {
    const ppOut = await run(`ps -p ${ppid} -o comm --no-headers 2>/dev/null`);
    parentName = ppOut.trim();
  } catch { /* ignore */ }

  // Open files count
  let openFiles = 0;
  try {
    const lsofOut = await run(`ls /proc/${pid}/fd 2>/dev/null | wc -l`);
    openFiles = parseInt(lsofOut.trim(), 10) || 0;
  } catch { /* ignore */ }

  return {
    pid,
    name,
    cmdline,
    cwd: cwdOut.trim(),
    user,
    startTime,
    cpuPercent: cpu,
    memoryMB: mem, // This is actually % from ps, we'll label it right in UI
    memoryPercent: mem,
    threads,
    openFiles,
    env,
    parentPid: ppid,
    parentName,
    children,
    ports,
  };
}

async function getProcessInfoDarwin(pid: number, run: (cmd: string) => Promise<string>): Promise<ProcessDetail | null> {
  const [psOut, portsOut, childrenOut] = await Promise.all([
    run(`ps -p ${pid} -o pid,ppid,user,%cpu,%mem,lstart,command 2>/dev/null | tail -1`).catch(() => ''),
    run(`lsof -i -P -n -p ${pid} 2>/dev/null | grep LISTEN || true`).catch(() => ''),
    run(`pgrep -P ${pid} 2>/dev/null || true`).catch(() => ''),
  ]);

  if (!psOut.trim()) return null;

  const parts = psOut.trim().split(/\s+/);
  const ppid = parseInt(parts[1], 10);
  const user = parts[2];
  const cpu = parts[3];
  const mem = parts[4];
  const startTime = parts.slice(5, 10).join(' ');
  const cmdline = parts.slice(10).join(' ');
  const name = cmdline.split('/').pop()?.split(' ')[0] || 'unknown';

  const ports: Array<{ port: number; state: string }> = [];
  for (const line of portsOut.split('\n')) {
    const portMatch = line.match(/:(\d+)\s/);
    if (portMatch) ports.push({ port: parseInt(portMatch[1], 10), state: 'LISTEN' });
  }

  const children: Array<{ pid: number; name: string; cmdline: string }> = [];
  for (const cpid of childrenOut.trim().split('\n')) {
    if (cpid.trim()) {
      try {
        const cInfo = await run(`ps -p ${cpid.trim()} -o comm --no-headers 2>/dev/null`);
        children.push({ pid: parseInt(cpid.trim(), 10), name: cInfo.trim(), cmdline: '' });
      } catch { /* ignore */ }
    }
  }

  return {
    pid,
    name,
    cmdline,
    cwd: '',
    user,
    startTime,
    cpuPercent: cpu,
    memoryMB: mem,
    memoryPercent: mem,
    threads: 0,
    openFiles: 0,
    env: {},
    parentPid: ppid,
    parentName: '',
    children,
    ports,
  };
}
