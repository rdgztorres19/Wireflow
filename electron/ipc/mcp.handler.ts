import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { wireflowMcpServer } from '../services/mcp/mcp-server.service';
import { mcpClientService, type McpServerConfig } from '../services/mcp/mcp-client.service';

export function registerMcpHandlers(): void {
  // ─── MCP Server ────────────────────────────────────
  ipcMain.handle(IPC_CHANNELS.MCP_SERVER_START, async (_event, port?: number) => {
    await wireflowMcpServer.start(port || 9100);
    return { running: true, port: wireflowMcpServer.getPort() };
  });

  ipcMain.handle(IPC_CHANNELS.MCP_SERVER_STOP, async () => {
    await wireflowMcpServer.stop();
    return { running: false };
  });

  ipcMain.handle(IPC_CHANNELS.MCP_SERVER_STATUS, () => {
    return { running: wireflowMcpServer.isRunning(), port: wireflowMcpServer.getPort() };
  });

  // ─── MCP Client ────────────────────────────────────
  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_CONNECT, async (_event, config: McpServerConfig) => {
    return await mcpClientService.connect(config);
  });

  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_DISCONNECT, async (_event, serverId: string) => {
    await mcpClientService.disconnect(serverId);
  });

  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_CALL_TOOL, async (_event, serverId: string, toolName: string, args: Record<string, unknown>) => {
    return await mcpClientService.callTool(serverId, toolName, args);
  });

  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_READ_RESOURCE, async (_event, serverId: string, uri: string) => {
    return await mcpClientService.readResource(serverId, uri);
  });

  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_GET_PROMPT, async (_event, serverId: string, name: string, args: Record<string, string>) => {
    return await mcpClientService.getPrompt(serverId, name, args);
  });

  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_LIST_TOOLS, async (_event, serverId: string) => {
    return await mcpClientService.listTools(serverId);
  });

  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_LIST_RESOURCES, async (_event, serverId: string) => {
    return await mcpClientService.listResources(serverId);
  });

  ipcMain.handle(IPC_CHANNELS.MCP_CLIENT_LIST_PROMPTS, async (_event, serverId: string) => {
    return await mcpClientService.listPrompts(serverId);
  });
}
