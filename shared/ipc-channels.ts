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
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
