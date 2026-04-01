import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { storageService } from '../services/storage/storage.service';

export function registerAnalyticsHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.BASELINE_GET, async (_event, endpointKey: string) => {
    return storageService.getBaseline(endpointKey);
  });

  ipcMain.handle(IPC_CHANNELS.BASELINE_SAVE, async (_event, endpointKey: string, data: { avgLatency: number; latencies: number[]; errorCount: number; totalCount: number }) => {
    storageService.saveBaseline(endpointKey, data);
  });

  ipcMain.handle(IPC_CHANNELS.ANOMALY_SAVE, async (_event, anomaly: any) => {
    storageService.saveAnomaly(anomaly);
  });

  ipcMain.handle(IPC_CHANNELS.ANOMALY_LIST, async (_event, limit?: number) => {
    return storageService.getRecentAnomalies(limit);
  });
}
