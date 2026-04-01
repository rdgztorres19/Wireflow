import { Client as SSHClient } from 'ssh2';
import { readFileSync } from 'node:fs';
import type { MachineConnection, SourceProcessInfo } from '../../../shared/types';

interface PortProcessMap {
  [port: string]: SourceProcessInfo;
}

/**
 * Resolves which process owns a given source port.
 *
 * Uses `sudo ss -tnpe` to get ALL connections with process info.
 * Without sudo, ss won't show PIDs of other users' processes.
 * Runs every second to catch short-lived ephemeral ports.
 */
export class ProcessResolver {
  private connection: MachineConnection;
  private sshClient: SSHClient | null = null;
  private sshReady = false;
  private portMap: PortProcessMap = {};
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private lastRefresh = 0;

  constructor(connection: MachineConnection) {
    this.connection = connection;

    if (connection.type === 'ssh') {
      this.connectSsh();
    }

    // Refresh every 1 second to catch ephemeral ports before they close
    this.refreshPortMap();
    this.refreshTimer = setInterval(() => this.refreshPortMap(), 1000);
  }

  async resolve(sourceIp: string, sourcePort: number): Promise<SourceProcessInfo | null> {
    const info = this.portMap[String(sourcePort)];
    if (info) return info;

    // Quick refresh if stale
    if (Date.now() - this.lastRefresh > 2000) {
      await this.refreshPortMap();
      return this.portMap[String(sourcePort)] || null;
    }

    return null;
  }

  private async refreshPortMap(): Promise<void> {
    try {
      let output: string;

      if (this.connection.type === 'local') {
        output = await this.execLocal();
      } else {
        output = await this.execRemote();
      }

      if (!output) return;
      this.parseSSOutput(output);
      this.lastRefresh = Date.now();
    } catch {
      // ignore
    }
  }

  /**
   * Parse ss -tnp output. Example lines:
   *
   * ESTAB  0  0  127.0.0.1:42944  127.0.0.1:8089  users:(("node",pid=1234,fd=12))
   * ESTAB  0  0  [::1]:42944      [::1]:8089       users:(("node",pid=1234,fd=12))
   * ESTAB  0  0  192.168.1.50:38712  192.168.1.100:8089  users:(("python3",pid=5678,fd=5))
   *
   * We need to extract:
   * - Local port (column 4) -> this is the source port of the outgoing connection
   * - Process name and PID from the users:(...) part
   *
   * We store BOTH the local port AND the peer port mappings so we can match
   * regardless of which side tcpdump captured.
   */
  private parseSSOutput(output: string): void {
    const newMap: PortProcessMap = {};

    for (const line of output.split('\n')) {
      // Must have process info
      if (!line.includes('users:(')) continue;
      // Skip LISTEN sockets - we want ESTAB connections
      if (line.startsWith('LISTEN')) continue;

      // Extract process name and PID
      const processMatch = line.match(/users:\(\("([^"]+)",pid=(\d+)/);
      if (!processMatch) continue;

      const processInfo: SourceProcessInfo = {
        pid: parseInt(processMatch[2], 10),
        name: processMatch[1],
      };

      // Parse columns: State Recv-Q Send-Q LocalAddr:Port PeerAddr:Port Process
      // Split by whitespace, but address:port can have brackets for IPv6
      const parts = line.trim().split(/\s+/);
      // Find address:port patterns - they contain ':'
      // Typically parts[3] = local addr:port, parts[4] = peer addr:port
      for (let i = 3; i <= 4 && i < parts.length; i++) {
        const addrPort = parts[i];
        // Extract port: last ':' followed by digits
        const lastColon = addrPort.lastIndexOf(':');
        if (lastColon >= 0) {
          const port = addrPort.substring(lastColon + 1);
          if (/^\d+$/.test(port)) {
            newMap[port] = processInfo;
          }
        }
      }
    }

    // Merge into existing map
    Object.assign(this.portMap, newMap);

    // Prevent map from growing too large
    const keys = Object.keys(this.portMap);
    if (keys.length > 10000) {
      const toDelete = keys.slice(0, keys.length - 5000);
      for (const k of toDelete) {
        delete this.portMap[k];
      }
    }
  }

  private execLocal(): Promise<string> {
    return new Promise((resolve) => {
      // On local machine, use child_process
      const { exec } = require('node:child_process');
      // Try with sudo first (needed to see PIDs of other processes)
      exec('ss -tnpe 2>/dev/null || ss -tnp 2>/dev/null', { timeout: 3000 }, (_err: unknown, stdout: string) => {
        resolve(stdout || '');
      });
    });
  }

  private execRemote(): Promise<string> {
    return new Promise((resolve) => {
      if (!this.sshClient || !this.sshReady) {
        resolve('');
        return;
      }

      // Use sudo on remote to see all process PIDs
      // Pipe password via stdin for sudo -S
      const password = this.connection.password || '';
      const cmd = password
        ? `echo '${password.replace(/'/g, "'\\''")}' | sudo -S ss -tnpe 2>/dev/null`
        : 'sudo ss -tnpe 2>/dev/null || ss -tnp 2>/dev/null';

      this.sshClient.exec(cmd, (err, stream) => {
        if (err) { resolve(''); return; }
        let out = '';
        stream.on('data', (data: Buffer) => { out += data.toString(); });
        stream.stderr.on('data', () => { /* ignore sudo password prompt output */ });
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
      console.log('[process-resolver] SSH connected for process lookups');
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
