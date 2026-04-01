import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { connectionManager } from '../services/connection-manager/connection-manager.service';
import type { MachineConnection } from '../../shared/types';
import { getMainWindow } from '../main';

export function registerConnectionHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.CONNECTION_LIST, async (): Promise<MachineConnection[]> => {
    return connectionManager.listConnections();
  });

  ipcMain.handle(IPC_CHANNELS.CONNECTION_ADD, async (_event, connection: MachineConnection): Promise<MachineConnection> => {
    const result = connectionManager.addConnection(connection);
    return result;
  });

  ipcMain.handle(IPC_CHANNELS.CONNECTION_UPDATE, async (_event, connection: MachineConnection): Promise<MachineConnection> => {
    return connectionManager.updateConnection(connection);
  });

  ipcMain.handle(IPC_CHANNELS.CONNECTION_DELETE, async (_event, id: string): Promise<void> => {
    connectionManager.deleteConnection(id);
  });

  ipcMain.handle(IPC_CHANNELS.CONNECTION_TEST, async (_event, id: string): Promise<{ success: boolean; error?: string; os?: string }> => {
    const result = await connectionManager.testConnection(id);
    const win = getMainWindow();
    if (win) {
      const connection = connectionManager.getConnection(id);
      if (connection) {
        win.webContents.send(IPC_CHANNELS.CONNECTION_STATUS, connection);
      }
    }
    return result;
  });
}
