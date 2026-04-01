import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, IpcChannel } from '../shared/ipc-channels';

const validInvokeChannels = new Set<string>([
  IPC_CHANNELS.CONNECTION_LIST,
  IPC_CHANNELS.CONNECTION_ADD,
  IPC_CHANNELS.CONNECTION_UPDATE,
  IPC_CHANNELS.CONNECTION_DELETE,
  IPC_CHANNELS.CONNECTION_TEST,
  IPC_CHANNELS.CAPTURE_START,
  IPC_CHANNELS.CAPTURE_STOP,
  IPC_CHANNELS.CAPTURE_CLEAR,
  IPC_CHANNELS.TARGET_LIST,
  IPC_CHANNELS.TARGET_ADD,
  IPC_CHANNELS.TARGET_UPDATE,
  IPC_CHANNELS.TARGET_DELETE,
  IPC_CHANNELS.SYSTEM_GET_PLATFORM,
  IPC_CHANNELS.SYSTEM_CHECK_TOOLS,
  IPC_CHANNELS.SESSION_SAVE,
  IPC_CHANNELS.SESSION_LIST,
  IPC_CHANNELS.SESSION_LOAD,
  IPC_CHANNELS.SESSION_DELETE,
  IPC_CHANNELS.SESSION_EXPORT,
  IPC_CHANNELS.CAPTURE_REPLAY,
  IPC_CHANNELS.BASELINE_SAVE,
  IPC_CHANNELS.BASELINE_GET,
  IPC_CHANNELS.ANOMALY_SAVE,
  IPC_CHANNELS.ANOMALY_LIST,
  IPC_CHANNELS.FILTER_LIST,
  IPC_CHANNELS.FILTER_SAVE,
  IPC_CHANNELS.FILTER_DELETE,
]);

const validEventChannels = new Set<string>([
  IPC_CHANNELS.CAPTURE_ON_REQUEST,
  IPC_CHANNELS.CAPTURE_ON_ERROR,
  IPC_CHANNELS.CONNECTION_STATUS,
]);

const electronAPI = {
  invoke: (channel: IpcChannel, ...args: unknown[]): Promise<unknown> => {
    if (!validInvokeChannels.has(channel)) {
      return Promise.reject(new Error(`Invalid IPC channel: ${channel}`));
    }
    return ipcRenderer.invoke(channel, ...args);
  },

  on: (channel: IpcChannel, callback: (...args: unknown[]) => void): void => {
    if (!validEventChannels.has(channel)) {
      console.warn(`Invalid event channel: ${channel}`);
      return;
    }
    ipcRenderer.on(channel, (_event, ...args) => callback(...args));
  },

  off: (channel: IpcChannel, callback: (...args: unknown[]) => void): void => {
    ipcRenderer.removeListener(channel, callback);
  },

  removeAllListeners: (channel: IpcChannel): void => {
    ipcRenderer.removeAllListeners(channel);
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);

export type ElectronAPI = typeof electronAPI;
