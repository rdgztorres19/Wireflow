import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'http' | 'stdio';
  url?: string;
  command?: string;
  args?: string[];
}

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpResourceInfo {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpPromptInfo {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

class McpClientService {
  private clients = new Map<string, Client>();
  private transports = new Map<string, any>();

  async connect(config: McpServerConfig): Promise<{ tools: McpToolInfo[]; resources: McpResourceInfo[]; prompts: McpPromptInfo[] }> {
    // Disconnect existing if any
    await this.disconnect(config.id);

    const client = new Client({ name: 'wireflow-client', version: '1.0.0' });

    let transport: any;
    if (config.transport === 'http' && config.url) {
      transport = new StreamableHTTPClientTransport(new URL(config.url));
    } else if (config.transport === 'stdio' && config.command) {
      transport = new StdioClientTransport({
        command: config.command,
        args: config.args || [],
      });
    } else {
      throw new Error('Invalid transport configuration');
    }

    await client.connect(transport);
    this.clients.set(config.id, client);
    this.transports.set(config.id, transport);

    // Fetch capabilities
    const [toolsResult, resourcesResult, promptsResult] = await Promise.allSettled([
      client.listTools(),
      client.listResources(),
      client.listPrompts(),
    ]);

    const tools: McpToolInfo[] = toolsResult.status === 'fulfilled'
      ? toolsResult.value.tools.map((t) => ({ name: t.name, description: t.description || '', inputSchema: t.inputSchema as Record<string, unknown> }))
      : [];

    const resources: McpResourceInfo[] = resourcesResult.status === 'fulfilled'
      ? resourcesResult.value.resources.map((r) => ({ uri: r.uri, name: r.name, description: r.description, mimeType: r.mimeType }))
      : [];

    const prompts: McpPromptInfo[] = promptsResult.status === 'fulfilled'
      ? promptsResult.value.prompts.map((p) => ({ name: p.name, description: p.description, arguments: p.arguments }))
      : [];

    return { tools, resources, prompts };
  }

  async disconnect(id: string): Promise<void> {
    const client = this.clients.get(id);
    if (client) {
      try { await client.close(); } catch { /* ignore */ }
      this.clients.delete(id);
    }
    const transport = this.transports.get(id);
    if (transport) {
      try { await transport.close(); } catch { /* ignore */ }
      this.transports.delete(id);
    }
  }

  async callTool(serverId: string, toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const client = this.clients.get(serverId);
    if (!client) throw new Error('Not connected to server');
    const result = await client.callTool({ name: toolName, arguments: args });
    return result;
  }

  async readResource(serverId: string, uri: string): Promise<unknown> {
    const client = this.clients.get(serverId);
    if (!client) throw new Error('Not connected to server');
    const result = await client.readResource({ uri });
    return result;
  }

  async getPrompt(serverId: string, name: string, args: Record<string, string>): Promise<unknown> {
    const client = this.clients.get(serverId);
    if (!client) throw new Error('Not connected to server');
    const result = await client.getPrompt({ name, arguments: args });
    return result;
  }

  async listTools(serverId: string): Promise<McpToolInfo[]> {
    const client = this.clients.get(serverId);
    if (!client) throw new Error('Not connected to server');
    const result = await client.listTools();
    return result.tools.map((t) => ({ name: t.name, description: t.description || '', inputSchema: t.inputSchema as Record<string, unknown> }));
  }

  async listResources(serverId: string): Promise<McpResourceInfo[]> {
    const client = this.clients.get(serverId);
    if (!client) throw new Error('Not connected to server');
    const result = await client.listResources();
    return result.resources.map((r) => ({ uri: r.uri, name: r.name, description: r.description, mimeType: r.mimeType }));
  }

  async listPrompts(serverId: string): Promise<McpPromptInfo[]> {
    const client = this.clients.get(serverId);
    if (!client) throw new Error('Not connected to server');
    const result = await client.listPrompts();
    return result.prompts.map((p) => ({ name: p.name, description: p.description, arguments: p.arguments }));
  }

  isConnected(id: string): boolean {
    return this.clients.has(id);
  }

  async disconnectAll(): Promise<void> {
    for (const id of this.clients.keys()) {
      await this.disconnect(id);
    }
  }
}

export const mcpClientService = new McpClientService();
