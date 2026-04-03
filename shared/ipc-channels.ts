export const IPC_CHANNELS = {
  // Connections
  CONNECTION_LIST: 'connection:list',
  CONNECTION_ADD: 'connection:add',
  CONNECTION_UPDATE: 'connection:update',
  CONNECTION_DELETE: 'connection:delete',
  CONNECTION_TEST: 'connection:test',
  CONNECTION_STATUS: 'connection:status',

  // Capture
  CAPTURE_START: 'capture:start',
  CAPTURE_STOP: 'capture:stop',
  CAPTURE_ON_REQUEST: 'capture:on-request',
  CAPTURE_ON_ERROR: 'capture:on-error',
  CAPTURE_CLEAR: 'capture:clear',

  // Targets
  TARGET_LIST: 'target:list',
  TARGET_ADD: 'target:add',
  TARGET_UPDATE: 'target:update',
  TARGET_DELETE: 'target:delete',

  // System
  SYSTEM_GET_PLATFORM: 'system:get-platform',
  SYSTEM_CHECK_TOOLS: 'system:check-tools',
  SYSTEM_PROCESS_INFO: 'system:process-info',

  // Sessions
  SESSION_SAVE: 'session:save',
  SESSION_LIST: 'session:list',
  SESSION_LOAD: 'session:load',
  SESSION_DELETE: 'session:delete',
  SESSION_EXPORT: 'session:export',

  // Replay
  CAPTURE_REPLAY: 'capture:replay',

  // Baselines & Anomalies
  BASELINE_SAVE: 'baseline:save',
  BASELINE_GET: 'baseline:get',
  ANOMALY_SAVE: 'anomaly:save',
  ANOMALY_LIST: 'anomaly:list',

  // Filters
  FILTER_LIST: 'filter:list',
  FILTER_SAVE: 'filter:save',
  FILTER_DELETE: 'filter:delete',

  // Health Monitor
  HEALTH_TARGET_LIST: 'health:target:list',
  HEALTH_TARGET_ADD: 'health:target:add',
  HEALTH_TARGET_UPDATE: 'health:target:update',
  HEALTH_TARGET_DELETE: 'health:target:delete',
  HEALTH_START: 'health:start',
  HEALTH_STOP: 'health:stop',
  HEALTH_CHECK_NOW: 'health:check-now',
  HEALTH_GET_RESULTS: 'health:get-results',
  HEALTH_GET_SUMMARIES: 'health:get-summaries',
  HEALTH_ON_RESULT: 'health:on-result',
  HEALTH_GET_SETTINGS: 'health:get-settings',
  HEALTH_SAVE_SETTINGS: 'health:save-settings',

  // Process Logs
  PROCESS_FETCH_LOGS: 'process:fetch-logs',

  // MCP Server
  MCP_SERVER_START: 'mcp:server:start',
  MCP_SERVER_STOP: 'mcp:server:stop',
  MCP_SERVER_STATUS: 'mcp:server:status',

  // MCP Client
  MCP_CLIENT_CONNECT: 'mcp:client:connect',
  MCP_CLIENT_DISCONNECT: 'mcp:client:disconnect',
  MCP_CLIENT_CALL_TOOL: 'mcp:client:call-tool',
  MCP_CLIENT_READ_RESOURCE: 'mcp:client:read-resource',
  MCP_CLIENT_GET_PROMPT: 'mcp:client:get-prompt',
  MCP_CLIENT_LIST_TOOLS: 'mcp:client:list-tools',
  MCP_CLIENT_LIST_RESOURCES: 'mcp:client:list-resources',
  MCP_CLIENT_LIST_PROMPTS: 'mcp:client:list-prompts',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
