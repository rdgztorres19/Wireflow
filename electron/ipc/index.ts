import { registerConnectionHandlers } from './connection.handler';
import { registerCaptureHandlers } from './capture.handler';
import { registerSystemHandlers } from './system.handler';
import { registerTargetHandlers } from './target.handler';
import { registerSessionHandlers } from './session.handler';
import { registerFilterHandlers } from './filter.handler';
import { registerAnalyticsHandlers } from './analytics.handler';
import { registerHealthHandlers } from './health.handler';
import { registerMcpHandlers } from './mcp.handler';

export function registerIpcHandlers(): void {
  registerConnectionHandlers();
  registerCaptureHandlers();
  registerSystemHandlers();
  registerTargetHandlers();
  registerSessionHandlers();
  registerFilterHandlers();
  registerAnalyticsHandlers();
  registerHealthHandlers();
  registerMcpHandlers();
}
