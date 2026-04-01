import { spawn, execSync, type ChildProcess } from 'node:child_process';
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client as SSHClient } from 'ssh2';
import { readFileSync } from 'node:fs';
import { connectionManager } from '../connection-manager/connection-manager.service';
import { TcpdumpParser } from './parsers/tcpdump.parser';
import { ProcessResolver } from './process-resolver';
import type { CapturedExchange, CaptureConfig, MachineConnection } from '../../../shared/types';

interface CaptureCallbacks {
  onRequest: (exchange: CapturedExchange) => void;
  onError: (error: string) => void;
}

interface ActiveCapture {
  procs: ChildProcess[];
  parser: TcpdumpParser;
  tempFiles: string[];
  sshClient?: SSHClient;
  processResolver?: ProcessResolver;
}

class CaptureService {
  private activeCaptures: Map<string, ActiveCapture> = new Map();

  start(config: CaptureConfig, callbacks: CaptureCallbacks): void {
    const connection = connectionManager.getConnection(config.machineId);
    if (!connection) {
      callbacks.onError(`Connection ${config.machineId} not found`);
      return;
    }

    this.stop(config.machineId);

    const parser = new TcpdumpParser(connection, config);
    const resolver = new ProcessResolver(connection);

    parser.on('exchange', async (exchange: CapturedExchange) => {
      // Resolve the source process that made this request
      try {
        const processInfo = await resolver.resolve(exchange.request.sourceIp, exchange.request.sourcePort);
        if (processInfo) {
          exchange.sourceProcess = processInfo;
        }
      } catch { /* ignore lookup failures */ }

      callbacks.onRequest(exchange);
    });

    if (connection.type === 'local') {
      this.startLocal(config, connection, parser, callbacks, resolver);
    } else {
      this.startSsh(config, connection, parser, callbacks, resolver);
    }
  }

  // ─── LOCAL CAPTURE (macOS / Linux) ────────────────────────────────
  private startLocal(
    config: CaptureConfig,
    connection: MachineConnection,
    parser: TcpdumpParser,
    callbacks: CaptureCallbacks,
    resolver: ProcessResolver,
  ): void {
    const tcpdumpArgs = this.buildTcpdumpArgs(connection, config);

    if (process.platform === 'darwin') {
      this.startMacOS(config, connection, tcpdumpArgs, parser, callbacks, resolver);
    } else if (process.platform === 'linux') {
      this.startLinux(config, tcpdumpArgs, parser, callbacks, resolver);
    }
  }

  private startMacOS(
    config: CaptureConfig,
    connection: MachineConnection,
    tcpdumpArgs: string[],
    parser: TcpdumpParser,
    callbacks: CaptureCallbacks,
    resolver: ProcessResolver,
  ): void {
    // Strategy:
    // 1. Create a FIFO (named pipe) BEFORE osascript runs
    // 2. osascript elevates a shell script that runs tcpdump writing to the FIFO
    // 3. We spawn `cat` on the FIFO which gives us streaming stdout
    //
    // The FIFO is key: no buffering, real-time line-by-line streaming.

    const ts = Date.now();
    const fifoPath = join(tmpdir(), `wireflow-fifo-${ts}`);
    const helperScript = join(tmpdir(), `wireflow-helper-${ts}.sh`);
    const pidFile = join(tmpdir(), `wireflow-pid-${ts}`);

    // Step 1: Create the FIFO as the current user
    console.log('[capture] Creating FIFO at:', fifoPath);
    try {
      execSync(`mkfifo "${fifoPath}"`);
      console.log('[capture] FIFO created OK');
    } catch (err) {
      console.error('[capture] Failed to create FIFO:', err);
      callbacks.onError('Failed to create capture pipe');
      return;
    }

    // Step 2: Write the helper script that runs as root.
    // The trap ensures that when we kill osascript (the parent), tcpdump also dies.
    // This avoids needing a second password prompt to kill tcpdump.
    const tcpdumpCmd = `/usr/sbin/tcpdump ${tcpdumpArgs.join(' ')}`;
    console.log('[capture] tcpdump command:', tcpdumpCmd);
    writeFileSync(helperScript, [
      '#!/bin/bash',
      // Trap: when this script receives SIGTERM/SIGINT/SIGHUP, kill tcpdump and cleanup
      `cleanup() { kill $PID 2>/dev/null; rm -f "${fifoPath}" "${pidFile}" "${helperScript}"; exit 0; }`,
      'trap cleanup SIGTERM SIGINT SIGHUP EXIT',
      `${tcpdumpCmd} > "${fifoPath}" 2>/dev/null &`,
      'PID=$!',
      `echo $PID > "${pidFile}"`,
      'wait $PID',
    ].join('\n'), { mode: 0o755 });
    console.log('[capture] Helper script written at:', helperScript);

    const capture: ActiveCapture = {
      procs: [],
      parser,
      tempFiles: [fifoPath, helperScript, pidFile],
      processResolver: resolver,
    };
    this.activeCaptures.set(config.machineId, capture);

    // Step 3: Start reading the FIFO FIRST (cat will block until writer connects)
    console.log('[capture] Starting cat on FIFO...');
    const catProc = spawn('cat', [fifoPath]);
    capture.procs.push(catProc);

    let buffer = '';
    let lineCount = 0;
    catProc.stdout?.on('data', (data: Buffer) => {
      const chunk = data.toString('utf-8');
      console.log(`[capture] cat got ${chunk.length} bytes`);
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) {
          lineCount++;
          if (lineCount <= 5) {
            console.log(`[capture] line ${lineCount}: ${line.substring(0, 120)}`);
          }
          parser.feedLine(line);
        }
      }
    });

    catProc.stderr?.on('data', (data: Buffer) => {
      console.error('[capture] cat stderr:', data.toString());
    });

    catProc.on('close', (code) => {
      console.log(`[capture] cat closed with code ${code}, total lines: ${lineCount}`);
    });

    // Step 4: Run the elevated helper script (this prompts for password)
    console.log('[capture] Launching osascript for elevation...');
    const osascriptProc = spawn('osascript', [
      '-e',
      `do shell script "bash '${helperScript}'" with administrator privileges`,
    ]);
    capture.procs.push(osascriptProc);

    osascriptProc.stdout?.on('data', (data: Buffer) => {
      console.log('[capture] osascript stdout:', data.toString().trim());
    });

    osascriptProc.stderr?.on('data', (data: Buffer) => {
      console.error('[capture] osascript stderr:', data.toString().trim());
    });

    osascriptProc.on('close', (code) => {
      console.log(`[capture] osascript closed with code ${code}`);
      if (code !== 0) {
        callbacks.onError('Capture canceled - administrator password required');
        this.cleanupCapture(config.machineId);
        return;
      }
      this.cleanupCapture(config.machineId);
    });

    callbacks.onError('__CAPTURE_STARTED__');
  }

  private startLinux(
    config: CaptureConfig,
    tcpdumpArgs: string[],
    parser: TcpdumpParser,
    callbacks: CaptureCallbacks,
    resolver: ProcessResolver,
  ): void {
    const proc = spawn('pkexec', ['tcpdump', ...tcpdumpArgs]);
    const capture: ActiveCapture = { procs: [proc], parser, tempFiles: [], processResolver: resolver };
    this.activeCaptures.set(config.machineId, capture);

    callbacks.onError('__CAPTURE_STARTED__');

    let buffer = '';
    proc.stdout?.on('data', (data: Buffer) => {
      buffer += data.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) parser.feedLine(line);
      }
    });

    proc.on('close', () => {
      this.cleanupCapture(config.machineId);
    });
  }

  // ─── SSH CAPTURE (using ssh2 library) ─────────────────────────────
  private startSsh(
    config: CaptureConfig,
    connection: MachineConnection,
    parser: TcpdumpParser,
    callbacks: CaptureCallbacks,
    resolver: ProcessResolver,
  ): void {
    const tcpdumpArgs = this.buildTcpdumpArgs(connection, config);
    // Use -S flag to read password from stdin, avoids needing NOPASSWD in sudoers
    const remoteCmd = `echo '${(connection.password || '').replace(/'/g, "'\\''")}' | sudo -S tcpdump ${tcpdumpArgs.join(' ')} 2>/dev/null`;

    console.log('[ssh-capture] Connecting to', connection.host, 'as', connection.username);
    console.log('[ssh-capture] Remote command:', `sudo -S tcpdump ${tcpdumpArgs.join(' ')}`);

    const client = new SSHClient();
    const capture: ActiveCapture = { procs: [], parser, tempFiles: [], sshClient: client, processResolver: resolver };
    this.activeCaptures.set(config.machineId, capture);

    const connectConfig: Record<string, unknown> = {
      host: connection.host,
      port: connection.port || 22,
      username: connection.username,
      readyTimeout: 10000,
      keepaliveInterval: 10000,
      keepaliveCountMax: 10,
    };

    if (connection.authMethod === 'password' && connection.password) {
      connectConfig.password = connection.password;
    } else if (connection.authMethod === 'key' && connection.keyPath) {
      try {
        const keyPath = connection.keyPath.replace(/^~/, process.env.HOME || '');
        connectConfig.privateKey = readFileSync(keyPath);
      } catch {
        callbacks.onError(`Cannot read SSH key: ${connection.keyPath}`);
        return;
      }
    } else if (connection.authMethod === 'agent') {
      connectConfig.agent = process.env.SSH_AUTH_SOCK;
    }

    client.on('ready', () => {
      console.log('[ssh-capture] SSH connected, executing tcpdump...');
      callbacks.onError('__CAPTURE_STARTED__');

      client.exec(remoteCmd, (err, stream) => {
        if (err) {
          console.error('[ssh-capture] exec error:', err.message);
          callbacks.onError(`SSH exec failed: ${err.message}`);
          client.end();
          return;
        }

        let buffer = '';
        let dataCount = 0;
        stream.on('data', (data: Buffer) => {
          const chunk = data.toString('utf-8');
          dataCount++;
          if (dataCount <= 5) {
            console.log(`[ssh-capture] data chunk #${dataCount} (${chunk.length} bytes): ${chunk.substring(0, 150)}`);
          }
          buffer += chunk;
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const cleaned = line.trim();
            if (cleaned) parser.feedLine(cleaned);
          }
        });

        stream.stderr.on('data', (data: Buffer) => {
          const msg = data.toString('utf-8').trim();
          if (msg) {
            console.log('[ssh-capture] stderr:', msg);
          }
        });

        stream.on('close', (code: number) => {
          console.log(`[ssh-capture] stream closed with code ${code}, received ${dataCount} data chunks`);
          client.end();
          this.cleanupCapture(config.machineId);
        });
      });
    });

    client.on('error', (err) => {
      console.error('[ssh-capture] connection error:', err.message);
      callbacks.onError(`SSH connection failed: ${err.message}`);
      this.cleanupCapture(config.machineId);
    });

    client.connect(connectConfig);
  }

  // ─── STOP / CLEANUP ───────────────────────────────────────────────
  stop(machineId: string): void {
    const capture = this.activeCaptures.get(machineId);
    if (!capture) return;

    // Kill child processes
    for (const proc of capture.procs) {
      if (proc && !proc.killed) {
        proc.kill('SIGTERM');
      }
    }

    // Close SSH client
    if (capture.sshClient) {
      capture.sshClient.end();
    }

    // On macOS, the helper script has a trap that kills tcpdump when it exits.
    // Killing the osascript process (done above) triggers the trap via SIGHUP.
    // No second password prompt needed.

    capture.parser.destroy();
    if (capture.processResolver) capture.processResolver.destroy();
    this.cleanupFiles(capture.tempFiles);
    this.activeCaptures.delete(machineId);
  }

  clear(): void {
    for (const [machineId] of this.activeCaptures) {
      this.stop(machineId);
    }
  }

  isCapturing(machineId: string): boolean {
    return this.activeCaptures.has(machineId);
  }

  private cleanupCapture(machineId: string): void {
    const capture = this.activeCaptures.get(machineId);
    if (!capture) return;
    capture.parser.destroy();
    if (capture.processResolver) capture.processResolver.destroy();
    this.cleanupFiles(capture.tempFiles);
    this.activeCaptures.delete(machineId);
  }

  private cleanupFiles(files: string[]): void {
    for (const file of files) {
      try {
        if (file && existsSync(file)) unlinkSync(file);
      } catch { /* ignore */ }
    }
  }

  private buildTcpdumpArgs(connection: MachineConnection, config: CaptureConfig): string[] {
    const os = connection.type === 'local' ? process.platform : connection.os;

    let portFilter = 'tcp port 80 or tcp port 443 or tcp port 8080 or tcp port 3000 or tcp port 8089';
    if (config.targets.length > 0) {
      const ports = new Set<string>();
      for (const target of config.targets) {
        if (!target.enabled) continue;
        const portMatch = target.pattern.match(/:(\d+)/);
        if (portMatch) ports.add(portMatch[1]);
      }
      if (ports.size > 0) {
        portFilter = [...ports].map((p) => `tcp port ${p}`).join(' or ');
      }
    }

    const iface = os === 'darwin' ? 'lo0' : 'any';
    return ['-i', iface, '-l', '-n', '-A', '-s', '0', portFilter];
  }
}

export const captureService = new CaptureService();
