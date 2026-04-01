import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { storageService } from '../services/storage/storage.service';
import type { ApiTarget } from '../../shared/types';

export function registerTargetHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.TARGET_LIST, async (): Promise<ApiTarget[]> => {
    return storageService.getTargets();
  });

  ipcMain.handle(IPC_CHANNELS.TARGET_ADD, async (_event, target: ApiTarget): Promise<ApiTarget> => {
    return storageService.addTarget(target);
  });

  ipcMain.handle(IPC_CHANNELS.TARGET_UPDATE, async (_event, target: ApiTarget): Promise<ApiTarget> => {
    return storageService.updateTarget(target);
  });

  ipcMain.handle(IPC_CHANNELS.TARGET_DELETE, async (_event, id: string): Promise<void> => {
    storageService.deleteTarget(id);
  });
}
