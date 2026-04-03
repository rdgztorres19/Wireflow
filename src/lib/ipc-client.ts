import { IPC_CHANNELS } from '../../shared/ipc-channels';
import type {
  MachineConnection,
  ApiTarget,
  CaptureConfig,
  CaptureSession,
  CapturedExchange,
  Platform,
  ToolCheck,
  ReplayResult,
  SavedFilter,
  ProcessDetail,
  HealthCheckTarget,
  HealthCheckResult,
  HealthCheckSummary,
  ProcessLogResult,
  McpServerConnection,
  McpConnectResult,
} from '../../shared/types';

declare global {
  interface Window {
    electronAPI: {
      invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
      on: (channel: string, callback: (...args: unknown[]) => void) => void;
      off: (channel: string, callback: (...args: unknown[]) => void) => void;
      removeAllListeners: (channel: string) => void;
    };
  }
}

export const ipcClient = {
  // ─── Connections ────────────────────────────────────
  listConnections: (): Promise<MachineConnection[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.CONNECTION_LIST) as Promise<MachineConnection[]>,

  addConnection: (connection: MachineConnection): Promise<MachineConnection> =>
    window.electronAPI.invoke(IPC_CHANNELS.CONNECTION_ADD, connection) as Promise<MachineConnection>,

  updateConnection: (connection: MachineConnection): Promise<MachineConnection> =>
    window.electronAPI.invoke(IPC_CHANNELS.CONNECTION_UPDATE, connection) as Promise<MachineConnection>,

  deleteConnection: (id: string): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.CONNECTION_DELETE, id) as Promise<void>,

  testConnection: (id: string): Promise<{ success: boolean; error?: string; os?: string }> =>
    window.electronAPI.invoke(IPC_CHANNELS.CONNECTION_TEST, id) as Promise<{ success: boolean; error?: string; os?: string }>,

  onConnectionStatus: (callback: (connection: MachineConnection) => void): void =>
    window.electronAPI.on(IPC_CHANNELS.CONNECTION_STATUS, callback as (...args: unknown[]) => void),

  // ─── Capture ───────────────────────────────────────
  startCapture: (config: CaptureConfig): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.CAPTURE_START, config) as Promise<void>,

  stopCapture: (machineId: string): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.CAPTURE_STOP, machineId) as Promise<void>,

  clearCapture: (): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.CAPTURE_CLEAR) as Promise<void>,

  onCaptureRequest: (callback: (exchange: CapturedExchange) => void): void =>
    window.electronAPI.on(IPC_CHANNELS.CAPTURE_ON_REQUEST, callback as (...args: unknown[]) => void),

  onCaptureError: (callback: (error: string) => void): void =>
    window.electronAPI.on(IPC_CHANNELS.CAPTURE_ON_ERROR, callback as (...args: unknown[]) => void),

  removeAllCaptureListeners: (): void => {
    window.electronAPI.removeAllListeners(IPC_CHANNELS.CAPTURE_ON_REQUEST);
    window.electronAPI.removeAllListeners(IPC_CHANNELS.CAPTURE_ON_ERROR);
  },

  // ─── Targets ───────────────────────────────────────
  listTargets: (): Promise<ApiTarget[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.TARGET_LIST) as Promise<ApiTarget[]>,

  addTarget: (target: ApiTarget): Promise<ApiTarget> =>
    window.electronAPI.invoke(IPC_CHANNELS.TARGET_ADD, target) as Promise<ApiTarget>,

  updateTarget: (target: ApiTarget): Promise<ApiTarget> =>
    window.electronAPI.invoke(IPC_CHANNELS.TARGET_UPDATE, target) as Promise<ApiTarget>,

  deleteTarget: (id: string): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.TARGET_DELETE, id) as Promise<void>,

  // ─── System ────────────────────────────────────────
  getPlatform: (): Promise<Platform> =>
    window.electronAPI.invoke(IPC_CHANNELS.SYSTEM_GET_PLATFORM) as Promise<Platform>,

  checkTools: (): Promise<ToolCheck> =>
    window.electronAPI.invoke(IPC_CHANNELS.SYSTEM_CHECK_TOOLS) as Promise<ToolCheck>,

  getProcessInfo: (pid: number, machineId: string): Promise<ProcessDetail | null> =>
    window.electronAPI.invoke(IPC_CHANNELS.SYSTEM_PROCESS_INFO, pid, machineId) as Promise<ProcessDetail | null>,

  // ─── Sessions ──────────────────────────────────────
  listSessions: (): Promise<CaptureSession[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.SESSION_LIST) as Promise<CaptureSession[]>,

  saveSession: (session: CaptureSession, exchanges: CapturedExchange[]): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.SESSION_SAVE, session, exchanges) as Promise<void>,

  loadSession: (id: string): Promise<CapturedExchange[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.SESSION_LOAD, id) as Promise<CapturedExchange[]>,

  deleteSession: (id: string): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.SESSION_DELETE, id) as Promise<void>,

  exportSession: (id: string, format: 'json' | 'har' | 'csv'): Promise<string> =>
    window.electronAPI.invoke(IPC_CHANNELS.SESSION_EXPORT, id, format) as Promise<string>,

  // ─── Replay ────────────────────────────────────────
  replayRequest: (exchange: { method: string; url: string; headers: Record<string, string>; body?: string }): Promise<ReplayResult> =>
    window.electronAPI.invoke(IPC_CHANNELS.CAPTURE_REPLAY, exchange) as Promise<ReplayResult>,

  // ─── Filters ───────────────────────────────────────
  listFilters: (): Promise<SavedFilter[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.FILTER_LIST) as Promise<SavedFilter[]>,

  saveFilter: (filter: SavedFilter): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.FILTER_SAVE, filter) as Promise<void>,

  deleteFilter: (id: string): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.FILTER_DELETE, id) as Promise<void>,

  // ─── Health Monitor ────────────────────────────────
  listHealthTargets: (): Promise<HealthCheckTarget[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_TARGET_LIST) as Promise<HealthCheckTarget[]>,

  addHealthTarget: (target: HealthCheckTarget): Promise<HealthCheckTarget> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_TARGET_ADD, target) as Promise<HealthCheckTarget>,

  updateHealthTarget: (target: HealthCheckTarget): Promise<HealthCheckTarget> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_TARGET_UPDATE, target) as Promise<HealthCheckTarget>,

  deleteHealthTarget: (id: string): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_TARGET_DELETE, id) as Promise<void>,

  startHealthMonitor: (intervalSec: number): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_START, intervalSec) as Promise<void>,

  stopHealthMonitor: (): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_STOP) as Promise<void>,

  checkHealthNow: (targetId: string): Promise<HealthCheckResult | null> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_CHECK_NOW, targetId) as Promise<HealthCheckResult | null>,

  getHealthResults: (targetId: string, limit?: number): Promise<HealthCheckResult[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_GET_RESULTS, targetId, limit) as Promise<HealthCheckResult[]>,

  getHealthSummaries: (): Promise<HealthCheckSummary[]> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_GET_SUMMARIES) as Promise<HealthCheckSummary[]>,

  getHealthSettings: (): Promise<{ intervalSec: number; enabled: boolean }> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_GET_SETTINGS) as Promise<{ intervalSec: number; enabled: boolean }>,

  saveHealthSettings: (settings: { intervalSec: number; enabled: boolean }): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.HEALTH_SAVE_SETTINGS, settings) as Promise<void>,

  onHealthResult: (callback: (result: HealthCheckResult) => void): void =>
    window.electronAPI.on(IPC_CHANNELS.HEALTH_ON_RESULT, callback as (...args: unknown[]) => void),

  removeHealthListeners: (): void => {
    window.electronAPI.removeAllListeners(IPC_CHANNELS.HEALTH_ON_RESULT);
  },

  // ─── Process Logs ──────────────────────────────────
  fetchProcessLogs: (pid: number, machineId: string): Promise<ProcessLogResult> =>
    window.electronAPI.invoke(IPC_CHANNELS.PROCESS_FETCH_LOGS, pid, machineId) as Promise<ProcessLogResult>,

  // ─── MCP Server ───────────────────────────────────
  startMcpServer: (port?: number): Promise<{ running: boolean; port: number }> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_SERVER_START, port) as Promise<{ running: boolean; port: number }>,

  stopMcpServer: (): Promise<{ running: boolean }> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_SERVER_STOP) as Promise<{ running: boolean }>,

  getMcpServerStatus: (): Promise<{ running: boolean; port: number }> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_SERVER_STATUS) as Promise<{ running: boolean; port: number }>,

  // ─── MCP Client ───────────────────────────────────
  mcpConnect: (config: McpServerConnection): Promise<McpConnectResult> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_CONNECT, config) as Promise<McpConnectResult>,

  mcpDisconnect: (serverId: string): Promise<void> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_DISCONNECT, serverId) as Promise<void>,

  mcpCallTool: (serverId: string, toolName: string, args: Record<string, unknown>): Promise<unknown> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_CALL_TOOL, serverId, toolName, args) as Promise<unknown>,

  mcpReadResource: (serverId: string, uri: string): Promise<unknown> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_READ_RESOURCE, serverId, uri) as Promise<unknown>,

  mcpGetPrompt: (serverId: string, name: string, args: Record<string, string>): Promise<unknown> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_GET_PROMPT, serverId, name, args) as Promise<unknown>,

  mcpListTools: (serverId: string): Promise<unknown> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_LIST_TOOLS, serverId) as Promise<unknown>,

  mcpListResources: (serverId: string): Promise<unknown> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_LIST_RESOURCES, serverId) as Promise<unknown>,

  mcpListPrompts: (serverId: string): Promise<unknown> =>
    window.electronAPI.invoke(IPC_CHANNELS.MCP_CLIENT_LIST_PROMPTS, serverId) as Promise<unknown>,
};
