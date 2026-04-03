import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { storageService } from '../storage/storage.service';

class WireflowMcpServer {
  private httpServer: http.Server | null = null;
  private mcpServer: McpServer | null = null;
  private transport: StreamableHTTPServerTransport | null = null;
  private port = 9100;
  private running = false;

  async start(port = 9100): Promise<void> {
    if (this.running) return;
    this.port = port;

    this.mcpServer = new McpServer(
      { name: 'wireflow', version: '1.0.0' },
      { capabilities: { tools: {}, resources: {}, prompts: {} } },
    );

    this.registerTools();
    this.registerResources();
    this.registerPrompts();

    this.transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });

    await this.mcpServer.connect(this.transport);

    this.httpServer = http.createServer((req, res) => {
      // CORS
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, mcp-session-id, mcp-protocol-version');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.url === '/mcp' || req.url === '/mcp/') {
        this.transport!.handleRequest(req, res);
      } else if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', server: 'wireflow-mcp', port: this.port }));
      } else {
        res.writeHead(404);
        res.end('Not found');
      }
    });

    return new Promise((resolve, reject) => {
      this.httpServer!.listen(this.port, () => {
        this.running = true;
        console.log(`[mcp-server] Wireflow MCP server running on http://localhost:${this.port}/mcp`);
        resolve();
      });
      this.httpServer!.on('error', reject);
    });
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    if (this.mcpServer) {
      await this.mcpServer.close();
      this.mcpServer = null;
    }
    if (this.httpServer) {
      this.httpServer.close();
      this.httpServer = null;
    }
    this.transport = null;
    this.running = false;
    console.log('[mcp-server] Stopped');
  }

  isRunning(): boolean { return this.running; }
  getPort(): number { return this.port; }

  private registerTools(): void {
    if (!this.mcpServer) return;

    // search_requests
    this.mcpServer.tool(
      'search_requests',
      'Search captured HTTP requests/responses. Filter by method, status code, path pattern, or limit results.',
      {
        method: z.string().optional().describe('HTTP method filter (GET, POST, PUT, DELETE, etc.)'),
        status: z.number().optional().describe('Response status code filter (e.g. 500, 404)'),
        pathLike: z.string().optional().describe('Path pattern to search (e.g. "/api/users")'),
        limit: z.number().optional().describe('Max number of results (default 20)'),
      },
      async ({ method, status, pathLike, limit }) => {
        const exchanges = storageService.queryExchanges({
          method, status, pathLike, limit: limit || 20,
        });
        const summary = exchanges.map((ex) => ({
          id: ex.id,
          timestamp: ex.timestamp,
          method: ex.request.method,
          url: ex.request.fullUrl,
          path: ex.request.path,
          status: ex.response?.statusCode,
          duration: ex.response?.duration,
          source: ex.sourceProcess?.name,
          machine: ex.machineName,
        }));
        return { content: [{ type: 'text' as const, text: JSON.stringify(summary, null, 2) }] };
      },
    );

    // get_request_detail
    this.mcpServer.tool(
      'get_request_detail',
      'Get full details of a captured HTTP exchange by ID, including headers, body, and process info.',
      { id: z.string().describe('The exchange ID') },
      async ({ id }) => {
        const exchanges = storageService.queryExchanges({ limit: 5000 });
        const ex = exchanges.find((e) => e.id === id);
        if (!ex) return { content: [{ type: 'text' as const, text: 'Exchange not found' }] };
        return { content: [{ type: 'text' as const, text: JSON.stringify(ex, null, 2) }] };
      },
    );

    // get_error_summary
    this.mcpServer.tool(
      'get_error_summary',
      'Get a summary of HTTP errors grouped by status code category (2xx, 3xx, 4xx, 5xx).',
      {},
      async () => {
        const stats = storageService.getExchangeCountByStatus();
        const total = storageService.getExchangeCount();
        return { content: [{ type: 'text' as const, text: JSON.stringify({ total, byStatus: stats }, null, 2) }] };
      },
    );

    // get_slow_requests
    this.mcpServer.tool(
      'get_slow_requests',
      'Get the slowest captured HTTP requests, ordered by response duration.',
      { limit: z.number().optional().describe('Number of slow requests to return (default 10)') },
      async ({ limit }) => {
        const slow = storageService.getSlowExchanges(limit || 10);
        const summary = slow.map((ex) => ({
          id: ex.id,
          method: ex.request.method,
          path: ex.request.path,
          status: ex.response?.statusCode,
          duration: ex.response?.duration,
          timestamp: ex.timestamp,
        }));
        return { content: [{ type: 'text' as const, text: JSON.stringify(summary, null, 2) }] };
      },
    );

    // get_health_status
    this.mcpServer.tool(
      'get_health_status',
      'Get the current health status of all monitored API targets, including uptime percentage and response times.',
      {},
      async () => {
        const summaries = storageService.getHealthSummaries();
        const result = summaries.map((s) => ({
          name: s.target.name,
          url: s.target.url,
          status: s.currentStatus,
          uptimePercent: s.uptimePercent,
          avgResponseTime: s.avgResponseTime,
          lastCheck: s.lastCheck ? {
            timestamp: s.lastCheck.timestamp,
            status: s.lastCheck.status,
            statusCode: s.lastCheck.statusCode,
            responseTime: s.lastCheck.responseTimeMs,
          } : null,
        }));
        return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
      },
    );

    // replay_request
    this.mcpServer.tool(
      'replay_request',
      'Re-send an HTTP request and get the response. Useful for testing or reproducing issues.',
      {
        method: z.string().describe('HTTP method (GET, POST, PUT, DELETE, etc.)'),
        url: z.string().describe('Full URL to send the request to'),
        headers: z.record(z.string()).optional().describe('Request headers as key-value pairs'),
        body: z.string().optional().describe('Request body (for POST/PUT/PATCH)'),
      },
      async ({ method, url, headers, body }) => {
        const nodeHttp = require('node:http');
        const nodeHttps = require('node:https');
        const { URL } = require('node:url');

        return new Promise<{ content: Array<{ type: 'text'; text: string }> }>((resolve) => {
          const startTime = Date.now();
          try {
            const targetUrl = new URL(url);
            const isHttps = targetUrl.protocol === 'https:';
            const transport = isHttps ? nodeHttps : nodeHttp;
            const reqHeaders = { ...headers };
            delete reqHeaders['content-length'];
            delete reqHeaders['accept-encoding'];

            if (body) reqHeaders['content-length'] = String(Buffer.byteLength(body));

            const req = transport.request({
              hostname: targetUrl.hostname,
              port: targetUrl.port || (isHttps ? 443 : 80),
              path: targetUrl.pathname + targetUrl.search,
              method,
              headers: reqHeaders,
            }, (res: any) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('end', () => {
                resolve({
                  content: [{ type: 'text', text: JSON.stringify({
                    statusCode: res.statusCode,
                    statusText: res.statusMessage,
                    headers: res.headers,
                    body: Buffer.concat(chunks).toString('utf-8'),
                    duration: Date.now() - startTime,
                  }, null, 2) }],
                });
              });
            });
            req.on('error', (err: Error) => {
              resolve({ content: [{ type: 'text', text: JSON.stringify({ error: err.message, duration: Date.now() - startTime }) }] });
            });
            if (body) req.write(body);
            req.end();
          } catch (err: any) {
            resolve({ content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }] });
          }
        });
      },
    );
  }

  private registerResources(): void {
    if (!this.mcpServer) return;

    this.mcpServer.resource('sessions', 'wireflow://sessions', async () => {
      const sessions = storageService.getSessions();
      return {
        contents: [{
          uri: 'wireflow://sessions',
          mimeType: 'application/json',
          text: JSON.stringify(sessions, null, 2),
        }],
      };
    });

    this.mcpServer.resource('session-detail', 'wireflow://session/{id}', async (uri) => {
      const id = uri.pathname.split('/').pop() || '';
      const exchanges = storageService.loadSession(id);
      return {
        contents: [{
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(exchanges, null, 2),
        }],
      };
    });
  }

  private registerPrompts(): void {
    if (!this.mcpServer) return;

    this.mcpServer.prompt(
      'analyze_errors',
      'Analyze recent HTTP errors and identify patterns',
      {},
      async () => {
        const errors = storageService.queryExchanges({ limit: 50 }).filter(
          (ex) => ex.response && ex.response.statusCode >= 400,
        );
        const summary = errors.map((ex) => ({
          method: ex.request.method,
          path: ex.request.path,
          status: ex.response?.statusCode,
          timestamp: ex.timestamp,
          source: ex.sourceProcess?.name,
          error: ex.response?.body?.substring(0, 200),
        }));

        return {
          messages: [{
            role: 'user' as const,
            content: {
              type: 'text' as const,
              text: `Analyze these ${errors.length} HTTP errors captured by Wireflow and identify patterns (temporal, by source, by endpoint, cascading failures):\n\n${JSON.stringify(summary, null, 2)}`,
            },
          }],
        };
      },
    );

    this.mcpServer.prompt(
      'debug_endpoint',
      'Help debug a specific API endpoint',
      { path: z.string().describe('The endpoint path to debug (e.g. /api/users)') },
      async ({ path }) => {
        const exchanges = storageService.queryExchanges({ pathLike: path, limit: 30 });
        const summary = exchanges.map((ex) => ({
          method: ex.request.method,
          path: ex.request.path,
          status: ex.response?.statusCode,
          duration: ex.response?.duration,
          timestamp: ex.timestamp,
          requestHeaders: ex.request.headers,
          responseHeaders: ex.response?.headers,
          requestBody: ex.request.body?.substring(0, 500),
          responseBody: ex.response?.body?.substring(0, 500),
        }));

        return {
          messages: [{
            role: 'user' as const,
            content: {
              type: 'text' as const,
              text: `Help me debug the endpoint "${path}". Here are the last ${exchanges.length} captured exchanges:\n\n${JSON.stringify(summary, null, 2)}\n\nAnalyze the patterns: response times, error rates, request/response bodies, and suggest what might be wrong.`,
            },
          }],
        };
      },
    );
  }
}

export const wireflowMcpServer = new WireflowMcpServer();
