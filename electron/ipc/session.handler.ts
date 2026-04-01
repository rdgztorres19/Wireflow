import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { storageService } from '../services/storage/storage.service';
import type { CaptureSession, CapturedExchange } from '../../shared/types';

export function registerSessionHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.SESSION_LIST, async (): Promise<CaptureSession[]> => {
    return storageService.getSessions();
  });

  ipcMain.handle(
    IPC_CHANNELS.SESSION_SAVE,
    async (_event, session: CaptureSession, exchanges: CapturedExchange[]): Promise<void> => {
      storageService.saveSession(session, exchanges);
    },
  );

  ipcMain.handle(IPC_CHANNELS.SESSION_LOAD, async (_event, id: string): Promise<CapturedExchange[]> => {
    return storageService.loadSession(id);
  });

  ipcMain.handle(IPC_CHANNELS.SESSION_DELETE, async (_event, id: string): Promise<void> => {
    storageService.deleteSession(id);
  });

  ipcMain.handle(IPC_CHANNELS.SESSION_EXPORT, async (_event, id: string, format: 'json' | 'har' | 'csv'): Promise<string> => {
    return storageService.exportSession(id, format);
  });
}
