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
  IPC_CHANNELS.SYSTEM_PROCESS_INFO,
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
  IPC_CHANNELS.HEALTH_TARGET_LIST,
  IPC_CHANNELS.HEALTH_TARGET_ADD,
  IPC_CHANNELS.HEALTH_TARGET_UPDATE,
  IPC_CHANNELS.HEALTH_TARGET_DELETE,
  IPC_CHANNELS.HEALTH_START,
  IPC_CHANNELS.HEALTH_STOP,
  IPC_CHANNELS.HEALTH_CHECK_NOW,
  IPC_CHANNELS.HEALTH_GET_RESULTS,
  IPC_CHANNELS.HEALTH_GET_SUMMARIES,
  IPC_CHANNELS.HEALTH_GET_SETTINGS,
  IPC_CHANNELS.HEALTH_SAVE_SETTINGS,
  IPC_CHANNELS.PROCESS_FETCH_LOGS,
  IPC_CHANNELS.MCP_SERVER_START,
  IPC_CHANNELS.MCP_SERVER_STOP,
  IPC_CHANNELS.MCP_SERVER_STATUS,
  IPC_CHANNELS.MCP_CLIENT_CONNECT,
  IPC_CHANNELS.MCP_CLIENT_DISCONNECT,
  IPC_CHANNELS.MCP_CLIENT_CALL_TOOL,
  IPC_CHANNELS.MCP_CLIENT_READ_RESOURCE,
  IPC_CHANNELS.MCP_CLIENT_GET_PROMPT,
  IPC_CHANNELS.MCP_CLIENT_LIST_TOOLS,
  IPC_CHANNELS.MCP_CLIENT_LIST_RESOURCES,
  IPC_CHANNELS.MCP_CLIENT_LIST_PROMPTS,
]);

const validEventChannels = new Set<string>([
  IPC_CHANNELS.CAPTURE_ON_REQUEST,
  IPC_CHANNELS.CAPTURE_ON_ERROR,
  IPC_CHANNELS.CONNECTION_STATUS,
  IPC_CHANNELS.HEALTH_ON_RESULT,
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
