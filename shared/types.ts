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
}
