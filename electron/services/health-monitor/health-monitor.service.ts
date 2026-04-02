import http from 'node:http';
import https from 'node:https';
import { BrowserWindow } from 'electron';
import { storageService } from '../storage/storage.service';
import type { HealthCheckTarget, HealthCheckResult } from '../../../shared/types';
import { IPC_CHANNELS } from '../../../shared/ipc-channels';

class HealthMonitorService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  start(intervalSec: number): void {
    this.stop();
    this.running = true;
    this.runChecks();
    this.timer = setInterval(() => this.runChecks(), intervalSec * 1000);
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  isRunning(): boolean {
    return this.running;
  }

  async checkSingleTarget(target: HealthCheckTarget): Promise<HealthCheckResult> {
    const startTime = Date.now();
    const result: HealthCheckResult = {
      id: `hc-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      targetId: target.id,
      timestamp: new Date().toISOString(),
      status: 'down',
    };

    try {
      const response = await this.httpRequest(target.url, target.method, target.timeoutMs);
      result.statusCode = response.statusCode;
      result.responseTimeMs = Date.now() - startTime;

      const expectedStatus = target.expectedStatus || 200;
      if (response.statusCode === expectedStatus) {
        result.status = result.responseTimeMs > target.timeoutMs * 0.8 ? 'degraded' : 'up';
      } else if (response.statusCode >= 200 && response.statusCode < 400) {
        result.status = 'degraded';
      } else {
        result.status = 'down';
        result.error = `Expected ${expectedStatus}, got ${response.statusCode}`;
      }
    } catch (err: any) {
      result.responseTimeMs = Date.now() - startTime;
      result.status = 'down';
      result.error = err.message || String(err);
    }

    return result;
  }

  private async runChecks(): Promise<void> {
    const targets = storageService.getHealthTargets().filter((t) => t.enabled);
    if (targets.length === 0) return;

    const results = await Promise.allSettled(
      targets.map((target) => this.checkSingleTarget(target)),
    );

    for (const settled of results) {
      if (settled.status === 'fulfilled') {
        const result = settled.value;
        storageService.insertHealthResult(result);
        this.broadcastResult(result);
      }
    }

    // Clean old results periodically (every ~100 cycles)
    if (Math.random() < 0.01) {
      storageService.cleanOldHealthResults(7);
    }
  }

  private broadcastResult(result: HealthCheckResult): void {
    const windows = BrowserWindow.getAllWindows();
    for (const win of windows) {
      win.webContents.send(IPC_CHANNELS.HEALTH_ON_RESULT, result);
    }
  }

  private httpRequest(url: string, method: string, timeoutMs: number): Promise<{ statusCode: number }> {
    return new Promise((resolve, reject) => {
      const lib = url.startsWith('https') ? https : http;
      const req = lib.request(url, { method, timeout: timeoutMs }, (res) => {
        // Consume response body to free up memory
        res.resume();
        resolve({ statusCode: res.statusCode || 0 });
      });

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Timeout after ${timeoutMs}ms`));
      });
      req.end();
    });
  }
}

export const healthMonitorService = new HealthMonitorService();
