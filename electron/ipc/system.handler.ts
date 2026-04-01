import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import type { Platform, ToolCheck } from '../../shared/types';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

export function registerSystemHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_PLATFORM, (): Platform => {
    return process.platform as Platform;
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_CHECK_TOOLS, async (): Promise<ToolCheck> => {
    const check = async (cmd: string): Promise<boolean> => {
      try {
        await execAsync(`which ${cmd} 2>/dev/null || where ${cmd} 2>nul`);
        return true;
      } catch {
        return false;
      }
    };

    const [tcpdump, tshark, pktmon, netsh] = await Promise.all([
      check('tcpdump'),
      check('tshark'),
      check('pktmon'),
      check('netsh'),
    ]);

    return { tcpdump, tshark, pktmon, netsh };
  });
}
