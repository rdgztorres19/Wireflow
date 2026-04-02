import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { Client as SSHClient } from 'ssh2';
import { readFileSync } from 'node:fs';
import { connectionManager } from '../connection-manager/connection-manager.service';
import type { ProcessLogResult, ProcessRuntime, MachineConnection } from '../../../shared/types';

const execAsync = promisify(exec);
const LOG_LINES = 100;

export class LogFetcher {
  async fetchLogs(pid: number, machineId: string): Promise<ProcessLogResult> {
    const connection = connectionManager.getConnection(machineId);
    if (!connection) throw new Error('Connection not found');

    const run = connection.type === 'local'
      ? (cmd: string) => execAsync(cmd, { timeout: 10000 }).then((r) => r.stdout)
      : (cmd: string) => this.sshExec(connection, cmd);

    const platform = connection.type === 'local' ? process.platform : 'linux';
    const runtime = await this.detectRuntime(pid, run, platform);

    return this.fetchByRuntime(pid, runtime, run, platform);
  }

  private async detectRuntime(pid: number, run: (cmd: string) => Promise<string>, platform: string): Promise<ProcessRuntime> {
    // Check Docker first
    try {
      if (platform === 'linux') {
        const cgroup = await run(`cat /proc/${pid}/cgroup 2>/dev/null`);
        if (cgroup.includes('docker') || cgroup.includes('containerd')) {
          return 'docker';
        }
      }
      // Check if running inside a docker container via process tree
      const cmdline = await run(`ps -p ${pid} -o args --no-headers 2>/dev/null || ps -p ${pid} -o command= 2>/dev/null`);
      if (cmdline.includes('docker')) return 'docker';
    } catch { /* continue */ }

    // Check PM2
    try {
      const envCheck = platform === 'linux'
        ? await run(`cat /proc/${pid}/environ 2>/dev/null | tr '\\0' '\\n' | grep PM2 || true`)
        : await run(`ps -p ${pid} -E 2>/dev/null | grep PM2 || true`);
      if (envCheck.includes('PM2')) return 'pm2';

      // Also check parent process
      const ppidOut = await run(`ps -p ${pid} -o ppid --no-headers 2>/dev/null || ps -p ${pid} -o ppid= 2>/dev/null`);
      const ppid = ppidOut.trim();
      if (ppid) {
        const parentCmd = await run(`ps -p ${ppid} -o args --no-headers 2>/dev/null || ps -p ${ppid} -o command= 2>/dev/null`);
        if (parentCmd.includes('PM2') || parentCmd.includes('pm2')) return 'pm2';
      }
    } catch { /* continue */ }

    // Check systemd (Linux only)
    if (platform === 'linux') {
      try {
        const systemdCheck = await run(`systemctl status ${pid} 2>/dev/null | head -1`);
        if (systemdCheck && !systemdCheck.includes('could not be found')) return 'systemd';
      } catch { /* continue */ }

      try {
        const cgroupLine = await run(`cat /proc/${pid}/cgroup 2>/dev/null | grep -o '[^/]*\\.service' | head -1`);
        if (cgroupLine.trim().endsWith('.service')) return 'systemd';
      } catch { /* continue */ }
    }

    // Check launchd (macOS only)
    if (platform === 'darwin') {
      try {
        const launchctl = await run(`launchctl list 2>/dev/null | grep ${pid} || true`);
        if (launchctl.trim()) return 'launchd';
      } catch { /* continue */ }
    }

    return 'plain';
  }

  private async fetchByRuntime(pid: number, runtime: ProcessRuntime, run: (cmd: string) => Promise<string>, platform: string): Promise<ProcessLogResult> {
    let logs = '';
    let source = '';

    switch (runtime) {
      case 'docker': {
        const result = await this.fetchDockerLogs(pid, run);
        logs = result.logs;
        source = result.source;
        break;
      }
      case 'pm2': {
        const result = await this.fetchPm2Logs(pid, run);
        logs = result.logs;
        source = result.source;
        break;
      }
      case 'systemd': {
        const result = await this.fetchSystemdLogs(pid, run);
        logs = result.logs;
        source = result.source;
        break;
      }
      case 'launchd': {
        const result = await this.fetchLaunchdLogs(pid, run);
        logs = result.logs;
        source = result.source;
        break;
      }
      default: {
        const result = await this.fetchPlainLogs(pid, run, platform);
        logs = result.logs;
        source = result.source;
        break;
      }
    }

    const lines = logs.split('\n');
    const truncated = lines.length > LOG_LINES;
    const trimmedLogs = truncated ? lines.slice(-LOG_LINES).join('\n') : logs;

    return { pid, runtime, logs: trimmedLogs, source, truncated };
  }

  private async fetchDockerLogs(pid: number, run: (cmd: string) => Promise<string>): Promise<{ logs: string; source: string }> {
    try {
      // Find container ID from the PID
      const cgroupOut = await run(`cat /proc/${pid}/cgroup 2>/dev/null | grep docker | head -1`);
      const containerMatch = cgroupOut.match(/([a-f0-9]{64})/);

      if (containerMatch) {
        const containerId = containerMatch[1].substring(0, 12);
        const logs = await run(`docker logs --tail ${LOG_LINES} ${containerId} 2>&1`);
        return { logs, source: `docker logs ${containerId}` };
      }

      // Fallback: try to find container by PID from docker inspect
      const containerList = await run(`docker ps -q 2>/dev/null`);
      for (const cid of containerList.trim().split('\n')) {
        if (!cid.trim()) continue;
        try {
          const inspect = await run(`docker inspect ${cid.trim()} --format '{{.State.Pid}}' 2>/dev/null`);
          if (inspect.trim() === String(pid)) {
            const logs = await run(`docker logs --tail ${LOG_LINES} ${cid.trim()} 2>&1`);
            return { logs, source: `docker logs ${cid.trim()}` };
          }
        } catch { /* continue */ }
      }
    } catch { /* continue */ }

    return { logs: 'Could not retrieve Docker container logs', source: 'docker' };
  }

  private async fetchPm2Logs(pid: number, run: (cmd: string) => Promise<string>): Promise<{ logs: string; source: string }> {
    try {
      // Get PM2 app name from the process
      const pm2List = await run(`pm2 jlist 2>/dev/null`);
      const apps = JSON.parse(pm2List);
      const app = apps.find((a: any) => a.pid === pid || a.pm_id === pid);

      if (app) {
        const name = app.name || app.pm_id;
        const logs = await run(`pm2 logs ${name} --lines ${LOG_LINES} --nostream 2>&1`);
        return { logs, source: `pm2 logs ${name}` };
      }

      // Fallback: read pm2 log files
      const homeDir = await run('echo $HOME');
      const logPath = `${homeDir.trim()}/.pm2/logs`;
      const logFiles = await run(`ls -t ${logPath}/*-out.log 2>/dev/null | head -1`);
      if (logFiles.trim()) {
        const logs = await run(`tail -${LOG_LINES} "${logFiles.trim()}" 2>/dev/null`);
        return { logs, source: logFiles.trim() };
      }
    } catch { /* continue */ }

    return { logs: 'Could not retrieve PM2 logs', source: 'pm2' };
  }

  private async fetchSystemdLogs(pid: number, run: (cmd: string) => Promise<string>): Promise<{ logs: string; source: string }> {
    try {
      // Get service name from cgroup
      const cgroupOut = await run(`cat /proc/${pid}/cgroup 2>/dev/null`);
      const serviceMatch = cgroupOut.match(/([^\s/]+\.service)/);

      if (serviceMatch) {
        const serviceName = serviceMatch[1];
        const logs = await run(`journalctl -u ${serviceName} -n ${LOG_LINES} --no-pager 2>/dev/null`);
        return { logs, source: `journalctl -u ${serviceName}` };
      }

      // Fallback: use PID directly
      const logs = await run(`journalctl _PID=${pid} -n ${LOG_LINES} --no-pager 2>/dev/null`);
      if (logs.trim()) return { logs, source: `journalctl _PID=${pid}` };
    } catch { /* continue */ }

    return { logs: 'Could not retrieve systemd logs', source: 'journalctl' };
  }

  private async fetchLaunchdLogs(pid: number, run: (cmd: string) => Promise<string>): Promise<{ logs: string; source: string }> {
    try {
      // Get process name
      const nameOut = await run(`ps -p ${pid} -o comm= 2>/dev/null`);
      const processName = nameOut.trim();

      if (processName) {
        const logs = await run(`log show --predicate 'process == "${processName}"' --last 5m --style compact 2>/dev/null | tail -${LOG_LINES}`);
        if (logs.trim()) return { logs, source: `log show (process: ${processName})` };
      }
    } catch { /* continue */ }

    return { logs: 'Could not retrieve launchd logs', source: 'log show' };
  }

  private async fetchPlainLogs(pid: number, run: (cmd: string) => Promise<string>, platform: string): Promise<{ logs: string; source: string }> {
    // Strategy: find log files in the process's working directory, or from stdout/stderr redirects

    // 1. Try to get working directory and find log files there
    try {
      let cwd = '';
      if (platform === 'linux') {
        cwd = (await run(`readlink -f /proc/${pid}/cwd 2>/dev/null`)).trim();
      } else {
        cwd = (await run(`lsof -p ${pid} 2>/dev/null | grep cwd | awk '{print $NF}'`)).trim();
      }

      if (cwd) {
        // Look for common log files
        const logPatterns = ['*.log', 'logs/*.log', 'log/*.log', 'output.log', 'app.log', 'server.log', 'error.log', 'combined.log'];
        for (const pattern of logPatterns) {
          try {
            const found = await run(`ls -t ${cwd}/${pattern} 2>/dev/null | head -1`);
            if (found.trim()) {
              const logs = await run(`tail -${LOG_LINES} "${found.trim()}" 2>/dev/null`);
              if (logs.trim()) return { logs, source: found.trim() };
            }
          } catch { /* continue */ }
        }
      }
    } catch { /* continue */ }

    // 2. Try to read from /proc/PID/fd/1 (stdout) and /proc/PID/fd/2 (stderr) - Linux only
    if (platform === 'linux') {
      try {
        const fdTarget = await run(`readlink /proc/${pid}/fd/1 2>/dev/null`);
        if (fdTarget.trim() && !fdTarget.includes('pipe') && !fdTarget.includes('/dev/')) {
          const logs = await run(`tail -${LOG_LINES} "${fdTarget.trim()}" 2>/dev/null`);
          if (logs.trim()) return { logs, source: fdTarget.trim() };
        }
      } catch { /* continue */ }

      try {
        const fdTarget = await run(`readlink /proc/${pid}/fd/2 2>/dev/null`);
        if (fdTarget.trim() && !fdTarget.includes('pipe') && !fdTarget.includes('/dev/')) {
          const logs = await run(`tail -${LOG_LINES} "${fdTarget.trim()}" 2>/dev/null`);
          if (logs.trim()) return { logs, source: fdTarget.trim() };
        }
      } catch { /* continue */ }
    }

    // 3. macOS: use unified log as last resort
    if (platform === 'darwin') {
      try {
        const nameOut = await run(`ps -p ${pid} -o comm= 2>/dev/null`);
        const processName = nameOut.trim();
        if (processName) {
          const logs = await run(`log show --predicate 'process == "${processName}"' --last 2m --style compact 2>/dev/null | tail -${LOG_LINES}`);
          if (logs.trim()) return { logs, source: `Unified Log (${processName})` };
        }
      } catch { /* continue */ }
    }

    // 4. Last resort: check common system log paths
    const sysLogPaths = platform === 'darwin'
      ? ['/var/log/system.log']
      : ['/var/log/syslog', '/var/log/messages'];

    for (const logPath of sysLogPaths) {
      try {
        const processName = (await run(`ps -p ${pid} -o comm= 2>/dev/null`)).trim();
        if (processName) {
          const logs = await run(`grep "${processName}" "${logPath}" 2>/dev/null | tail -${LOG_LINES}`);
          if (logs.trim()) return { logs, source: `${logPath} (grep ${processName})` };
        }
      } catch { /* continue */ }
    }

    return { logs: `No log files found for PID ${pid}. The process may write to stdout only (not redirected to a file).`, source: 'none' };
  }

  private sshExec(connection: MachineConnection, cmd: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const client = new SSHClient();
      const config: Record<string, unknown> = {
        host: connection.host,
        port: connection.port || 22,
        username: connection.username,
        readyTimeout: 10000,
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
          let errOut = '';
          stream.on('data', (data: Buffer) => out += data.toString());
          stream.stderr.on('data', (data: Buffer) => errOut += data.toString());
          stream.on('close', () => { client.end(); resolve(out || errOut); });
        });
      });
      client.on('error', reject);
      client.connect(config);
    });
  }
}

export const logFetcher = new LogFetcher();
