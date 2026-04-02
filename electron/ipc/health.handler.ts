import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { storageService } from '../services/storage/storage.service';
import { healthMonitorService } from '../services/health-monitor/health-monitor.service';
import { logFetcher } from '../services/log-fetcher/log-fetcher.service';
import type { HealthCheckTarget, HealthCheckResult, HealthCheckSummary, ProcessLogResult } from '../../shared/types';

export function registerHealthHandlers(): void {
  // ─── Health Targets CRUD ────────────────────────────
  ipcMain.handle(IPC_CHANNELS.HEALTH_TARGET_LIST, (): HealthCheckTarget[] => {
    return storageService.getHealthTargets();
  });

  ipcMain.handle(IPC_CHANNELS.HEALTH_TARGET_ADD, (_event, target: HealthCheckTarget): HealthCheckTarget => {
    storageService.saveHealthTarget(target);
    return target;
  });

  ipcMain.handle(IPC_CHANNELS.HEALTH_TARGET_UPDATE, (_event, target: HealthCheckTarget): HealthCheckTarget => {
    storageService.saveHealthTarget(target);
    return target;
  });

  ipcMain.handle(IPC_CHANNELS.HEALTH_TARGET_DELETE, (_event, id: string): void => {
    storageService.deleteHealthTarget(id);
  });

  // ─── Health Monitor Control ─────────────────────────
  ipcMain.handle(IPC_CHANNELS.HEALTH_START, (_event, intervalSec: number): void => {
    healthMonitorService.start(intervalSec);
  });

  ipcMain.handle(IPC_CHANNELS.HEALTH_STOP, (): void => {
    healthMonitorService.stop();
  });

  ipcMain.handle(IPC_CHANNELS.HEALTH_CHECK_NOW, async (_event, targetId: string): Promise<HealthCheckResult | null> => {
    const targets = storageService.getHealthTargets();
    const target = targets.find((t) => t.id === targetId);
    if (!target) return null;

    const result = await healthMonitorService.checkSingleTarget(target);
    storageService.insertHealthResult(result);
    return result;
  });

  // ─── Health Results ─────────────────────────────────
  ipcMain.handle(IPC_CHANNELS.HEALTH_GET_RESULTS, (_event, targetId: string, limit?: number): HealthCheckResult[] => {
    return storageService.getHealthResults(targetId, limit);
  });

  ipcMain.handle(IPC_CHANNELS.HEALTH_GET_SUMMARIES, (): HealthCheckSummary[] => {
    return storageService.getHealthSummaries();
  });

  // ─── Health Settings ────────────────────────────────
  ipcMain.handle(IPC_CHANNELS.HEALTH_GET_SETTINGS, (): { intervalSec: number; enabled: boolean } => {
    const interval = storageService.getSetting('healthCheckIntervalSec');
    const enabled = storageService.getSetting('healthCheckEnabled');
    return {
      intervalSec: interval ? parseInt(interval, 10) : 30,
      enabled: enabled === 'true',
    };
  });

  ipcMain.handle(IPC_CHANNELS.HEALTH_SAVE_SETTINGS, (_event, settings: { intervalSec: number; enabled: boolean }): void => {
    storageService.saveSetting('healthCheckIntervalSec', String(settings.intervalSec));
    storageService.saveSetting('healthCheckEnabled', String(settings.enabled));

    if (settings.enabled) {
      healthMonitorService.start(settings.intervalSec);
    } else {
      healthMonitorService.stop();
    }
  });

  // ─── Process Log Fetching ──────────────────────────
  ipcMain.handle(IPC_CHANNELS.PROCESS_FETCH_LOGS, async (_event, pid: number, machineId: string): Promise<ProcessLogResult> => {
    return logFetcher.fetchLogs(pid, machineId);
  });
}
