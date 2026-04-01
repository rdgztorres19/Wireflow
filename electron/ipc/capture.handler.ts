import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { captureService } from '../services/capture/capture.service';
import { storageService } from '../services/storage/storage.service';
import { getMainWindow } from '../main';
import type { CaptureConfig } from '../../shared/types';

export function registerCaptureHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.CAPTURE_START, async (_event, config: CaptureConfig): Promise<void> => {
    const win = getMainWindow();
    if (!win) return;

    captureService.start(config, {
      onRequest: (exchange) => {
        // Persist to SQLite
        storageService.insertExchange(exchange);
        win.webContents.send(IPC_CHANNELS.CAPTURE_ON_REQUEST, exchange);
      },
      onError: (message) => {
        if (message === '__CAPTURE_STARTED__') {
          win.webContents.send(IPC_CHANNELS.CAPTURE_ON_ERROR, '__CAPTURE_STARTED__');
          return;
        }
        win.webContents.send(IPC_CHANNELS.CAPTURE_ON_ERROR, message);
      },
    });
  });

  ipcMain.handle(IPC_CHANNELS.CAPTURE_STOP, async (_event, machineId: string): Promise<void> => {
    captureService.stop(machineId);
  });

  ipcMain.handle(IPC_CHANNELS.CAPTURE_CLEAR, async (): Promise<void> => {
    captureService.clear();
  });

  ipcMain.handle(
    IPC_CHANNELS.CAPTURE_REPLAY,
    async (_event, exchange: { method: string; url: string; headers: Record<string, string>; body?: string }) => {
      const http = require('node:http');
      const https = require('node:https');
      const { URL } = require('node:url');

      return new Promise((resolve) => {
        const startTime = Date.now();
        try {
          const targetUrl = new URL(exchange.url);
          const isHttps = targetUrl.protocol === 'https:';
          const transport = isHttps ? https : http;
          const reqHeaders = { ...exchange.headers };
          delete reqHeaders['content-length'];
          delete reqHeaders['transfer-encoding'];
          delete reqHeaders['accept-encoding']; // Avoid compressed responses that Node can't decompress
          delete reqHeaders['connection'];
          // Recalculate content-length if body is present
          if (exchange.body) {
            reqHeaders['content-length'] = String(Buffer.byteLength(exchange.body));
          }
          console.log('[replay] URL:', exchange.url, 'Method:', exchange.method, 'Body:', exchange.body ? exchange.body.substring(0, 200) : '(none)');

          const req = transport.request(
            {
              hostname: targetUrl.hostname,
              port: targetUrl.port || (isHttps ? 443 : 80),
              path: targetUrl.pathname + targetUrl.search,
              method: exchange.method,
              headers: reqHeaders,
            },
            (res: any) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('end', () => {
                const resHeaders: Record<string, string> = {};
                for (const [k, v] of Object.entries(res.headers)) {
                  if (v) resHeaders[k] = Array.isArray(v) ? v.join(', ') : String(v);
                }
                resolve({
                  statusCode: res.statusCode,
                  statusText: res.statusMessage,
                  headers: resHeaders,
                  body: Buffer.concat(chunks).toString('utf-8'),
                  duration: Date.now() - startTime,
                });
              });
            },
          );
          req.on('error', (err: Error) => {
            resolve({ statusCode: 0, statusText: err.message, headers: {}, body: err.message, duration: Date.now() - startTime });
          });
          if (exchange.body) req.write(exchange.body);
          req.end();
        } catch (err: any) {
          resolve({ statusCode: 0, statusText: err.message, headers: {}, body: err.message, duration: Date.now() - startTime });
        }
      });
    },
  );
}
