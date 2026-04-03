// ─── Platform ────────────────────────────────────────────────────
export type Platform = 'darwin' | 'win32' | 'linux';

// ─── Connection ──────────────────────────────────────────────────
export type ConnectionType = 'local' | 'ssh';
export type AuthMethod = 'password' | 'key' | 'agent';
export type ConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error';

export interface MachineConnection {
  id: string;
  name: string;
  type: ConnectionType;
  host: string;
  port: number;
  username: string;
  authMethod: AuthMethod;
  keyPath?: string;
  password?: string;
  os?: Platform;
  status: ConnectionStatus;
  lastConnected?: string;
  error?: string;
}

// ─── HTTP Request/Response ───────────────────────────────────────
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS' | 'CONNECT' | 'TRACE';

export interface HttpRequest {
  method: HttpMethod;
  url: string;
  fullUrl: string;
  path: string;
  queryParams: Record<string, string>;
  host: string;
  sourceIp: string;
  sourcePort: number;
  destIp: string;
  destPort: number;
  headers: Record<string, string>;
  body?: string;
  contentType?: string;
  contentLength?: number;
  protocol: string;
}

export interface HttpResponse {
  statusCode: number;
  statusText: string;
  headers: Record<string, string>;
  body?: string;
  contentType?: string;
  contentLength?: number;
  duration: number;
}

export interface SourceProcessInfo {
  pid: number;
  name: string;
  cmdline?: string;
}

export interface ProcessDetail {
  pid: number;
  name: string;
  cmdline: string;
  cwd: string;
  user: string;
  startTime: string;
  cpuPercent: string;
  memoryMB: string;
  memoryPercent: string;
  threads: number;
  openFiles: number;
  env: Record<string, string>;
  parentPid: number;
  parentName: string;
  children: Array<{ pid: number; name: string; cmdline: string }>;
  ports: Array<{ port: number; state: string }>;
}

export interface CapturedExchange {
  id: string;
  request: HttpRequest;
  response?: HttpResponse;
  machineId: string;
  machineName: string;
  timestamp: string;
  bookmarked: boolean;
  sourceProcess?: SourceProcessInfo;
  notes?: string;
}

export interface SavedFilter {
  id: string;
  name: string;
  searchQuery: string;
  methodFilter: string;
  statusFilter: string;
  regexMode: boolean;
}

export interface ReplayResult {
  statusCode: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  duration: number;
}

// ─── API Target ──────────────────────────────────────────────────
export interface ApiTarget {
  id: string;
  pattern: string;
  enabled: boolean;
  description: string;
}

// ─── Capture Session ─────────────────────────────────────────────
export interface CaptureSession {
  id: string;
  name: string;
  startTime: string;
  endTime?: string;
  machineId: string;
  machineName: string;
  exchangeCount: number;
  targets: string[];
}

// ─── Tool Availability ──────────────────────────────────────────
export interface ToolCheck {
  tcpdump: boolean;
  tshark: boolean;
  pktmon: boolean;
  netsh: boolean;
}

// ─── Capture Config ─────────────────────────────────────────────
export interface CaptureConfig {
  machineId: string;
  targets: ApiTarget[];
  maxBodySize: number;
  captureResponse: boolean;
}

// ─── App Settings ───────────────────────────────────────────────
export interface AppSettings {
  theme: 'dark' | 'light' | 'system';
  maxBodySize: number;
  autoStartCapture: boolean;
  captureResponses: boolean;
  maxStoredExchanges: number;
  healthCheckIntervalSec: number;
  healthCheckEnabled: boolean;
}

// ─── Health Check ───────────────────────────────────────────────
export interface HealthCheckTarget {
  id: string;
  name: string;
  url: string;
  method: 'GET' | 'HEAD';
  expectedStatus?: number;
  timeoutMs: number;
  enabled: boolean;
  machineId?: string;
}

export interface HealthCheckResult {
  id: string;
  targetId: string;
  timestamp: string;
  status: 'up' | 'down' | 'degraded';
  statusCode?: number;
  responseTimeMs?: number;
  error?: string;
}

export interface HealthCheckSummary {
  target: HealthCheckTarget;
  currentStatus: 'up' | 'down' | 'degraded' | 'unknown';
  uptimePercent: number;
  avgResponseTime: number;
  lastCheck?: HealthCheckResult;
  history: HealthCheckResult[];
}

// ─── Process Log Fetch ──────────────────────────────────────────
export type ProcessRuntime = 'systemd' | 'docker' | 'pm2' | 'plain' | 'launchd' | 'unknown';

export interface ProcessLogResult {
  pid: number;
  runtime: ProcessRuntime;
  logs: string;
  source: string;
  truncated: boolean;
}

// ─── MCP ────────────────────────────────────────────────────────
export interface McpServerConnection {
  id: string;
  name: string;
  transport: 'http' | 'stdio';
  url?: string;
  command?: string;
  args?: string[];
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpPrompt {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

export interface McpConnectResult {
  tools: McpTool[];
  resources: McpResource[];
  prompts: McpPrompt[];
}
