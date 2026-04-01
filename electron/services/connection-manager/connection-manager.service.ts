import { storageService } from '../storage/storage.service';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Client as SSHClient } from 'ssh2';
import type { MachineConnection, Platform } from '../../../shared/types';

class ConnectionManager {
  private connections: MachineConnection[] = [];

  constructor() {
    this.connections = storageService.getConnections();
  }

  listConnections(): MachineConnection[] {
    return this.connections;
  }

  getConnection(id: string): MachineConnection | undefined {
    return this.connections.find((c) => c.id === id);
  }

  addConnection(connection: MachineConnection): MachineConnection {
    connection.status = 'disconnected';
    this.connections.push(connection);
    storageService.saveConnections(this.connections);
    return connection;
  }

  updateConnection(connection: MachineConnection): MachineConnection {
    const idx = this.connections.findIndex((c) => c.id === connection.id);
    if (idx >= 0) {
      this.connections[idx] = { ...this.connections[idx], ...connection };
      storageService.saveConnections(this.connections);
      return this.connections[idx];
    }
    throw new Error(`Connection ${connection.id} not found`);
  }

  deleteConnection(id: string): void {
    this.connections = this.connections.filter((c) => c.id !== id);
    storageService.saveConnections(this.connections);
  }

  async testConnection(id: string): Promise<{ success: boolean; error?: string; os?: string }> {
    const connection = this.getConnection(id);
    if (!connection) return { success: false, error: 'Connection not found' };

    try {
      if (connection.type === 'local') {
        const os = process.platform as Platform;
        this.updateConnectionStatus(id, 'connected', os);
        return { success: true, os };
      }

      // SSH test using ssh2 library
      const osName = await this.sshExec(connection, 'uname -s');
      const osLower = osName.trim().toLowerCase();
      const os: Platform = osLower.includes('darwin') ? 'darwin' : osLower.includes('linux') ? 'linux' : 'win32';
      this.updateConnectionStatus(id, 'connected', os);
      return { success: true, os };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      this.updateConnectionStatus(id, 'error', undefined, error);
      return { success: false, error };
    }
  }

  /** Execute a command on a remote machine via ssh2 and return stdout */
  private sshExec(connection: MachineConnection, command: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const client = new SSHClient();
      const connectConfig: Record<string, unknown> = {
        host: connection.host,
        port: connection.port || 22,
        username: connection.username,
        readyTimeout: 10000,
      };

      if (connection.authMethod === 'password' && connection.password) {
        connectConfig.password = connection.password;
      } else if (connection.authMethod === 'key' && connection.keyPath) {
        try {
          const keyPath = connection.keyPath.replace(/^~/, process.env.HOME || '');
          connectConfig.privateKey = readFileSync(keyPath);
        } catch (err) {
          reject(new Error(`Cannot read SSH key: ${connection.keyPath}`));
          return;
        }
      } else if (connection.authMethod === 'agent') {
        connectConfig.agent = process.env.SSH_AUTH_SOCK;
      }

      client.on('ready', () => {
        client.exec(command, (err, stream) => {
          if (err) {
            client.end();
            reject(err);
            return;
          }
          let stdout = '';
          let stderr = '';
          stream.on('data', (data: Buffer) => {
            stdout += data.toString();
          });
          stream.stderr.on('data', (data: Buffer) => {
            stderr += data.toString();
          });
          stream.on('close', () => {
            client.end();
            if (stderr && !stdout) {
              reject(new Error(stderr.trim()));
            } else {
              resolve(stdout);
            }
          });
        });
      });

      client.on('error', (err) => {
        reject(new Error(`SSH connection failed: ${err.message}`));
      });

      client.connect(connectConfig);
    });
  }

  private updateConnectionStatus(id: string, status: MachineConnection['status'], os?: Platform, error?: string): void {
    const idx = this.connections.findIndex((c) => c.id === id);
    if (idx >= 0) {
      this.connections[idx].status = status;
      if (os) this.connections[idx].os = os;
      if (error) this.connections[idx].error = error;
      if (status === 'connected') {
        this.connections[idx].lastConnected = new Date().toISOString();
        this.connections[idx].error = undefined;
      }
      storageService.saveConnections(this.connections);
    }
  }

  /** Spawn an SSH command for streaming (used by capture) */
  spawnSshCommand(connection: MachineConnection, remoteCmd: string): ChildProcess {
    const args = ['-o', 'StrictHostKeyChecking=no', '-o', 'ConnectTimeout=10', '-tt'];
    if (connection.port && connection.port !== 22) {
      args.push('-p', String(connection.port));
    }
    if (connection.authMethod === 'key' && connection.keyPath) {
      const keyPath = connection.keyPath.replace(/^~/, process.env.HOME || '');
      args.push('-i', keyPath);
    }
    args.push(`${connection.username}@${connection.host}`);
    args.push(remoteCmd);
    return spawn('ssh', args);
  }

  spawnLocalCommand(cmd: string, cmdArgs: string[]): ChildProcess {
    return spawn(cmd, cmdArgs);
  }
}

export const connectionManager = new ConnectionManager();
