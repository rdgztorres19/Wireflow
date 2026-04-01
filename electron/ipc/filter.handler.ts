import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { storageService } from '../services/storage/storage.service';
import type { SavedFilter } from '../../shared/types';

export function registerFilterHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.FILTER_LIST, async (): Promise<SavedFilter[]> => {
    return storageService.getFilters();
  });

  ipcMain.handle(IPC_CHANNELS.FILTER_SAVE, async (_event, filter: SavedFilter): Promise<void> => {
    storageService.saveFilter(filter);
  });

  ipcMain.handle(IPC_CHANNELS.FILTER_DELETE, async (_event, id: string): Promise<void> => {
    storageService.deleteFilter(id);
  });
}
