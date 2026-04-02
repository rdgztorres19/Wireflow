import { Client as SSHClient } from 'ssh2';
import { readFileSync } from 'node:fs';
import type { MachineConnection, SourceProcessInfo } from '../../../shared/types';

interface PortProcessMap {
  [port: string]: SourceProcessInfo;
}

/**
 * Resolves which process owns a given source port.
 *
 * Two strategies combined:
 * 1. Background polling: `ss -tnpe` every 500ms builds a port->process cache
 * 2. On-demand lookup: when a request arrives and cache misses, does a targeted
 *    `ss -tnp sport = :PORT` immediately for that specific port
 */
export class ProcessResolver {
  private connection: MachineConnection;
  private sshClient: SSHClient | null = null;
  private sshReady = false;
  private portMap: PortProcessMap = {};
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private lastRefresh = 0;
  private pendingLookups = new Map<string, Promise<SourceProcessInfo | null>>();
  private isDarwin: boolean;

  constructor(connection: MachineConnection) {
    this.connection = connection;
    // SSH remotes are always Linux; local depends on platform
    this.isDarwin = connection.type === 'local' && process.platform === 'darwin';

    if (connection.type === 'ssh') {
      this.connectSsh();
    }

    // Background poll every 500ms
    this.refreshPortMap();
    this.refreshTimer = setInterval(() => this.refreshPortMap(), 500);
  }

  async resolve(sourceIp: string, sourcePort: number): Promise<SourceProcessInfo | null> {
    const portStr = String(sourcePort);

    // Check cache first
    const cached = this.portMap[portStr];
    if (cached) return cached;

    // On-demand targeted lookup for this specific port
    // Deduplicate concurrent lookups for the same port
    if (!this.pendingLookups.has(portStr)) {
      const lookup = this.targetedLookup(sourcePort);
      this.pendingLookups.set(portStr, lookup);
      lookup.finally(() => this.pendingLookups.delete(portStr));
    }

    return this.pendingLookups.get(portStr)!;
  }

  /**
   * Targeted lookup: ask ss for a specific port only.
   * Much faster than full `ss -tnp` and more likely to catch
   * short-lived connections.
   */
  private async targetedLookup(port: number): Promise<SourceProcessInfo | null> {
    try {
      let output: string;

      if (this.isDarwin) {
        // macOS: use lsof to find process by source port
        const cmd = `lsof -i TCP:${port} -n -P 2>/dev/null | grep -v LISTEN`;
        output = await this.execCmd(cmd);
        if (!output) return null;
        const info = this.parseLsofProcess(output);
        if (info) this.portMap[String(port)] = info;
        return info;
      }

      const cmd = `ss -tnpe sport = :${port} 2>/dev/null`;
      if (this.connection.type === 'local') {
        output = await this.execCmd(cmd);
      } else {
        output = await this.execRemoteCmd(cmd);
      }

      if (!output) return null;
      const info = this.parseFirstProcess(output);
      if (info) this.portMap[String(port)] = info;
      return info;
    } catch {
      return null;
    }
  }

  private async refreshPortMap(): Promise<void> {
    try {
      let output: string;

      if (this.isDarwin) {
        // macOS: use lsof for all TCP connections with process info
        output = await this.execCmd('lsof -i TCP -n -P -F pcn 2>/dev/null');
        if (output) {
          this.parseLsofBulk(output);
          this.lastRefresh = Date.now();
        }
        return;
      }

      if (this.connection.type === 'local') {
        output = await this.execCmd('ss -tnpe 2>/dev/null || ss -tnp 2>/dev/null');
      } else {
        output = await this.execRemoteCmd(
          this.connection.password
            ? `echo '${this.connection.password.replace(/'/g, "'\\''")}' | sudo -S ss -tnpe 2>/dev/null`
            : 'sudo ss -tnpe 2>/dev/null || ss -tnp 2>/dev/null'
        );
      }

      if (!output) return;
      this.parseBulkOutput(output);
      this.lastRefresh = Date.now();
    } catch {
      // ignore
    }
  }

  /** Parse first process info found in ss output */
  private parseFirstProcess(output: string): SourceProcessInfo | null {
    for (const line of output.split('\n')) {
      if (!line.includes('users:(')) continue;
      const match = line.match(/users:\(\("([^"]+)",pid=(\d+)/);
      if (match) {
        return { pid: parseInt(match[2], 10), name: match[1] };
      }
    }
    return null;
  }

  /** Parse full ss output into port map */
  private parseBulkOutput(output: string): void {
    const newMap: PortProcessMap = {};

    for (const line of output.split('\n')) {
      if (!line.includes('users:(')) continue;
      if (line.startsWith('LISTEN')) continue;

      const processMatch = line.match(/users:\(\("([^"]+)",pid=(\d+)/);
      if (!processMatch) continue;

      const processInfo: SourceProcessInfo = {
        pid: parseInt(processMatch[2], 10),
        name: processMatch[1],
      };

      // Parse columns to extract ports
      const parts = line.trim().split(/\s+/);
      for (let i = 3; i <= 4 && i < parts.length; i++) {
        const addrPort = parts[i];
        const lastColon = addrPort.lastIndexOf(':');
        if (lastColon >= 0) {
          const port = addrPort.substring(lastColon + 1);
          if (/^\d+$/.test(port)) {
            newMap[port] = processInfo;
          }
        }
      }
    }

    Object.assign(this.portMap, newMap);

    // Prevent unbounded growth
    const keys = Object.keys(this.portMap);
    if (keys.length > 10000) {
      const toDelete = keys.slice(0, keys.length - 5000);
      for (const k of toDelete) delete this.portMap[k];
    }
  }

  /** Parse single lsof output line to get process info (macOS targeted lookup) */
  private parseLsofProcess(output: string): SourceProcessInfo | null {
    // lsof output: COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME
    for (const line of output.split('\n')) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 9) continue;
      if (parts[0] === 'COMMAND') continue; // header
      const name = parts[0];
      const pid = parseInt(parts[1], 10);
      if (!isNaN(pid)) {
        return { pid, name };
      }
    }
    return null;
  }

  /** Parse lsof -F pcn bulk output for macOS (field-mode output) */
  private parseLsofBulk(output: string): void {
    const newMap: PortProcessMap = {};
    let currentPid = 0;
    let currentName = '';

    for (const line of output.split('\n')) {
      if (!line) continue;
      const prefix = line[0];
      const value = line.substring(1);

      switch (prefix) {
        case 'p':
          currentPid = parseInt(value, 10);
          break;
        case 'c':
          currentName = value;
          break;
        case 'n': {
          // n field: e.g. "127.0.0.1:9089->127.0.0.1:52341" or "localhost:9089"
          if (!currentPid || !currentName) break;
          // Extract all ports from the connection string
          const portMatches = value.match(/:(\d+)/g);
          if (portMatches) {
            const info: SourceProcessInfo = { pid: currentPid, name: currentName };
            for (const pm of portMatches) {
              const port = pm.substring(1);
              newMap[port] = info;
            }
          }
          break;
        }
      }
    }

    Object.assign(this.portMap, newMap);

    // Prevent unbounded growth
    const keys = Object.keys(this.portMap);
    if (keys.length > 10000) {
      const toDelete = keys.slice(0, keys.length - 5000);
      for (const k of toDelete) delete this.portMap[k];
    }
  }

  private execCmd(cmd: string): Promise<string> {
    return new Promise((resolve) => {
      const { exec } = require('node:child_process');
      exec(cmd, { timeout: 2000 }, (_err: unknown, stdout: string) => {
        resolve(stdout || '');
      });
    });
  }

  private execRemoteCmd(cmd: string): Promise<string> {
    return new Promise((resolve) => {
      if (!this.sshClient || !this.sshReady) {
        resolve('');
        return;
      }

      this.sshClient.exec(cmd, (err, stream) => {
        if (err) { resolve(''); return; }
        let out = '';
        stream.on('data', (data: Buffer) => { out += data.toString(); });
        stream.stderr.on('data', () => { /* ignore */ });
        stream.on('close', () => resolve(out));
        stream.on('error', () => resolve(''));
      });
    });
  }

  private connectSsh(): void {
    const client = new SSHClient();
    this.sshClient = client;

    const connectConfig: Record<string, unknown> = {
      host: this.connection.host,
      port: this.connection.port || 22,
      username: this.connection.username,
      readyTimeout: 5000,
      keepaliveInterval: 30000,
    };

    if (this.connection.authMethod === 'password' && this.connection.password) {
      connectConfig.password = this.connection.password;
    } else if (this.connection.authMethod === 'key' && this.connection.keyPath) {
      try {
        const keyPath = this.connection.keyPath.replace(/^~/, process.env.HOME || '');
        connectConfig.privateKey = readFileSync(keyPath);
      } catch { return; }
    } else if (this.connection.authMethod === 'agent') {
      connectConfig.agent = process.env.SSH_AUTH_SOCK;
    }

    client.on('ready', () => {
      this.sshReady = true;
      console.log('[process-resolver] SSH connected');
    });

    client.on('error', () => { this.sshReady = false; });

    client.on('close', () => {
      this.sshReady = false;
      this.sshClient = null;
      setTimeout(() => { if (!this.sshClient) this.connectSsh(); }, 5000);
    });

    client.connect(connectConfig);
  }

  destroy(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.sshClient) {
      this.sshClient.end();
      this.sshClient = null;
    }
    this.sshReady = false;
    this.portMap = {};
  }
}
