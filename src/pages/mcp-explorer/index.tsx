import { useEffect, useState, useCallback } from 'react';
import { Plug, Plus, X, Play, Square, Loader2, Wrench, Database, MessageSquare, Trash2, RefreshCw, Server, Globe, Terminal, ChevronRight, ChevronDown, Copy, Zap } from 'lucide-react';
import { ipcClient } from '@/lib/ipc-client';
import { JsonTreeViewer } from '@/components/json-tree';
import type { McpServerConnection, McpTool, McpResource, McpPrompt, McpConnectResult } from '../../../shared/types';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const STORAGE_KEY = 'wireflow-mcp-servers';

function loadServers(): McpServerConnection[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}
function saveServers(servers: McpServerConnection[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(servers));
}

export default function McpExplorerPage() {
  const [servers, setServers] = useState<McpServerConnection[]>(loadServers);
  const [connected, setConnected] = useState<Map<string, McpConnectResult>>(new Map());
  const [connecting, setConnecting] = useState<Set<string>>(new Set());
  const [activeServer, setActiveServer] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'tools' | 'resources' | 'prompts'>('tools');
  const [showAddForm, setShowAddForm] = useState(false);
  const [mcpServerStatus, setMcpServerStatus] = useState({ running: false, port: 9100 });

  // MCP Server status
  useEffect(() => {
    ipcClient.getMcpServerStatus().then(setMcpServerStatus);
  }, []);

  useEffect(() => { saveServers(servers); }, [servers]);

  const handleConnect = async (server: McpServerConnection) => {
    setConnecting((prev) => new Set(prev).add(server.id));
    try {
      const result = await ipcClient.mcpConnect(server);
      setConnected((prev) => new Map(prev).set(server.id, result));
      setActiveServer(server.id);
      toast.success(`Connected to ${server.name}`);
    } catch (err: any) {
      toast.error(`Failed: ${err.message}`);
    } finally {
      setConnecting((prev) => { const s = new Set(prev); s.delete(server.id); return s; });
    }
  };

  const handleDisconnect = async (id: string) => {
    await ipcClient.mcpDisconnect(id);
    setConnected((prev) => { const m = new Map(prev); m.delete(id); return m; });
    if (activeServer === id) setActiveServer(null);
  };

  const addServer = (server: McpServerConnection) => {
    setServers((prev) => [...prev, server]);
    setShowAddForm(false);
  };

  const deleteServer = async (id: string) => {
    await handleDisconnect(id);
    setServers((prev) => prev.filter((s) => s.id !== id));
  };

  const toggleMcpServer = async () => {
    if (mcpServerStatus.running) {
      await ipcClient.stopMcpServer();
      setMcpServerStatus({ running: false, port: mcpServerStatus.port });
    } else {
      const result = await ipcClient.startMcpServer(mcpServerStatus.port);
      setMcpServerStatus(result);
    }
  };

  const activeResult = activeServer ? connected.get(activeServer) : null;
  const activeServerInfo = servers.find((s) => s.id === activeServer);

  return (
    <div className="flex h-[calc(100vh-100px)] gap-0 -mt-2">
      {/* Sidebar */}
      <div className="w-[270px] shrink-0 flex flex-col border-r border-border bg-card/50">
        {/* Wireflow MCP Server toggle */}
        <div className="p-3 border-b border-border space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className={cn('size-4', mcpServerStatus.running ? 'text-green-500' : 'text-muted-foreground/40')} />
              <span className="text-xs font-semibold">Wireflow MCP Server</span>
            </div>
            <button onClick={toggleMcpServer} className={cn('cursor-pointer px-2 py-1 rounded text-[10px] font-medium transition-colors', mcpServerStatus.running ? 'bg-red-500/10 text-red-500' : 'bg-green-500/10 text-green-500')}>
              {mcpServerStatus.running ? 'Stop' : 'Start'}
            </button>
          </div>
          {mcpServerStatus.running && (
            <div className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-green-500 animate-pulse" />
              <span className="text-[10px] text-muted-foreground font-mono">localhost:{mcpServerStatus.port}/mcp</span>
              <button onClick={() => { navigator.clipboard.writeText(`http://localhost:${mcpServerStatus.port}/mcp`); toast.success('URL copied'); }} className="cursor-pointer text-muted-foreground hover:text-foreground"><Copy className="size-2.5" /></button>
            </div>
          )}
        </div>

        {/* Servers header */}
        <div className="flex items-center justify-between px-3 h-10 border-b border-border">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">MCP Servers</span>
          <button onClick={() => setShowAddForm(true)} className="cursor-pointer p-1 rounded hover:bg-muted text-muted-foreground" title="Add server">
            <Plus className="size-3.5" />
          </button>
        </div>

        {/* Server list */}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {servers.length === 0 && !showAddForm && (
            <div className="text-center py-8">
              <Plug className="size-6 text-muted-foreground/20 mx-auto mb-2" />
              <p className="text-[10px] text-muted-foreground">No MCP servers added</p>
              <p className="text-[10px] text-muted-foreground/50">Add a server to explore its capabilities</p>
            </div>
          )}
          {servers.map((server) => {
            const isConnected = connected.has(server.id);
            const isConnecting = connecting.has(server.id);
            return (
              <div
                key={server.id}
                className={cn('group rounded-md p-2 cursor-pointer transition-colors',
                  activeServer === server.id ? 'bg-primary/10' : 'hover:bg-muted')}
                onClick={() => { if (isConnected) setActiveServer(server.id); }}
              >
                <div className="flex items-center gap-2">
                  <span className={cn('size-2 rounded-full shrink-0', isConnected ? 'bg-green-500' : 'bg-zinc-500/40')} />
                  <span className="text-xs font-medium flex-1 truncate">{server.name}</span>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    {isConnected ? (
                      <button onClick={(e) => { e.stopPropagation(); handleDisconnect(server.id); }} className="cursor-pointer p-0.5 rounded hover:bg-red-500/10 text-muted-foreground hover:text-red-500"><Square className="size-3" /></button>
                    ) : (
                      <button onClick={(e) => { e.stopPropagation(); handleConnect(server); }} disabled={isConnecting} className="cursor-pointer p-0.5 rounded hover:bg-green-500/10 text-muted-foreground hover:text-green-500">
                        {isConnecting ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                      </button>
                    )}
                    <button onClick={(e) => { e.stopPropagation(); deleteServer(server.id); }} className="cursor-pointer p-0.5 rounded hover:bg-red-500/10 text-muted-foreground hover:text-red-500"><Trash2 className="size-3" /></button>
                  </div>
                </div>
                <div className="flex items-center gap-1 mt-0.5 ml-4">
                  {server.transport === 'http' ? <Globe className="size-2.5 text-muted-foreground/50" /> : <Terminal className="size-2.5 text-muted-foreground/50" />}
                  <span className="text-[9px] text-muted-foreground/50 font-mono truncate">{server.url || server.command}</span>
                </div>
                {isConnected && (
                  <div className="flex gap-2 mt-1 ml-4 text-[9px] text-muted-foreground/60">
                    <span>{connected.get(server.id)!.tools.length} tools</span>
                    <span>{connected.get(server.id)!.resources.length} resources</span>
                    <span>{connected.get(server.id)!.prompts.length} prompts</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main panel */}
      <div className="flex-1 flex flex-col min-w-0">
        {activeResult && activeServerInfo ? (
          <>
            {/* Tabs */}
            <div className="flex items-center px-4 h-10 border-b border-border bg-muted/20">
              {(['tools', 'resources', 'prompts'] as const).map((tab) => {
                const count = tab === 'tools' ? activeResult.tools.length : tab === 'resources' ? activeResult.resources.length : activeResult.prompts.length;
                const Icon = tab === 'tools' ? Wrench : tab === 'resources' ? Database : MessageSquare;
                return (
                  <button key={tab} onClick={() => setActiveTab(tab)}
                    className={cn('cursor-pointer flex items-center gap-1.5 px-3 h-full text-xs font-medium border-b-2 transition-colors capitalize',
                      activeTab === tab ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                    <Icon className="size-3.5" />{tab} ({count})
                  </button>
                );
              })}
              <div className="flex-1" />
              <span className="text-xs text-muted-foreground">{activeServerInfo.name}</span>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {activeTab === 'tools' && <ToolsPanel tools={activeResult.tools} serverId={activeServer!} />}
              {activeTab === 'resources' && <ResourcesPanel resources={activeResult.resources} serverId={activeServer!} />}
              {activeTab === 'prompts' && <PromptsPanel prompts={activeResult.prompts} serverId={activeServer!} />}
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center space-y-2">
              <Plug className="size-12 text-muted-foreground/15 mx-auto" />
              <p className="text-sm text-muted-foreground">Connect to an MCP server</p>
              <p className="text-xs text-muted-foreground/50">Add a server and click connect to explore its tools, resources, and prompts</p>
            </div>
          </div>
        )}
      </div>

      {/* Add Server Modal */}
      {showAddForm && <AddServerForm onClose={() => setShowAddForm(false)} onAdd={addServer} />}
    </div>
  );
}

// ─── Tools Panel ─────────────────────────────────────────────
function ToolsPanel({ tools, serverId }: { tools: McpTool[]; serverId: string }) {
  const [expandedTool, setExpandedTool] = useState<string | null>(null);
  const [toolArgs, setToolArgs] = useState<Record<string, string>>({});
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState<unknown>(null);

  const executeTool = async (name: string) => {
    setExecuting(true);
    setResult(null);
    try {
      const parsedArgs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(toolArgs)) {
        try { parsedArgs[k] = JSON.parse(v); } catch { parsedArgs[k] = v; }
      }
      const res = await ipcClient.mcpCallTool(serverId, name, parsedArgs);
      setResult(res);
    } catch (err: any) {
      setResult({ error: err.message });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-2">
      {tools.map((tool) => {
        const isExpanded = expandedTool === tool.name;
        const properties = (tool.inputSchema as any)?.properties || {};
        const required = (tool.inputSchema as any)?.required || [];
        return (
          <div key={tool.name} className="rounded-lg border border-border overflow-hidden">
            <button onClick={() => { setExpandedTool(isExpanded ? null : tool.name); setToolArgs({}); setResult(null); }}
              className="cursor-pointer w-full flex items-center gap-2 px-4 py-3 hover:bg-muted/30 text-left transition-colors">
              {isExpanded ? <ChevronDown className="size-3.5 text-muted-foreground shrink-0" /> : <ChevronRight className="size-3.5 text-muted-foreground shrink-0" />}
              <Wrench className="size-3.5 text-blue-500 shrink-0" />
              <span className="text-sm font-medium font-mono">{tool.name}</span>
              <span className="text-xs text-muted-foreground truncate flex-1">{tool.description}</span>
              {Object.keys(properties).length > 0 && <span className="text-[10px] text-muted-foreground/50">{Object.keys(properties).length} params</span>}
            </button>

            {isExpanded && (
              <div className="border-t border-border p-4 space-y-3 bg-muted/10">
                {tool.description && <p className="text-xs text-muted-foreground">{tool.description}</p>}

                {Object.keys(properties).length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[10px] font-semibold text-muted-foreground uppercase">Parameters</div>
                    {Object.entries(properties).map(([key, schema]: [string, any]) => (
                      <div key={key} className="space-y-0.5">
                        <label className="text-xs font-medium">
                          {key} <span className="text-muted-foreground font-normal">({schema.type || 'any'})</span>
                          {required.includes(key) && <span className="text-red-500 ml-0.5">*</span>}
                        </label>
                        {schema.description && <p className="text-[10px] text-muted-foreground/60">{schema.description}</p>}
                        <input
                          value={toolArgs[key] || ''}
                          onChange={(e) => setToolArgs({ ...toolArgs, [key]: e.target.value })}
                          placeholder={schema.type === 'number' ? '0' : schema.type === 'boolean' ? 'true/false' : 'value'}
                          className="w-full h-7 px-2 rounded-md border border-input bg-background text-xs font-mono"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <button onClick={() => executeTool(tool.name)} disabled={executing}
                  className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 disabled:opacity-50">
                  {executing ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                  Execute
                </button>

                {result && (
                  <div className="mt-2">
                    <div className="text-[10px] font-semibold text-muted-foreground uppercase mb-1">Result</div>
                    <JsonTreeViewer body={JSON.stringify(result, null, 2)} contentType="application/json" />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {tools.length === 0 && <p className="text-xs text-muted-foreground text-center py-8">No tools available</p>}
    </div>
  );
}

// ─── Resources Panel ─────────────────────────────────────────
function ResourcesPanel({ resources, serverId }: { resources: McpResource[]; serverId: string }) {
  const [reading, setReading] = useState<string | null>(null);
  const [content, setContent] = useState<Record<string, unknown>>({});

  const readResource = async (uri: string) => {
    setReading(uri);
    try {
      const result = await ipcClient.mcpReadResource(serverId, uri);
      setContent((prev) => ({ ...prev, [uri]: result }));
    } catch (err: any) {
      setContent((prev) => ({ ...prev, [uri]: { error: err.message } }));
    } finally {
      setReading(null);
    }
  };

  return (
    <div className="space-y-2">
      {resources.map((resource) => (
        <div key={resource.uri} className="rounded-lg border border-border p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Database className="size-3.5 text-green-500 shrink-0" />
            <span className="text-sm font-medium">{resource.name}</span>
            {resource.mimeType && <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">{resource.mimeType}</span>}
          </div>
          <div className="text-xs font-mono text-muted-foreground">{resource.uri}</div>
          {resource.description && <p className="text-xs text-muted-foreground/70">{resource.description}</p>}
          <button onClick={() => readResource(resource.uri)} disabled={reading === resource.uri}
            className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium bg-green-500/10 text-green-500 hover:bg-green-500/20">
            {reading === resource.uri ? <Loader2 className="size-2.5 animate-spin" /> : <Database className="size-2.5" />} Read
          </button>
          {content[resource.uri] && (
            <div className="mt-2">
              <JsonTreeViewer body={JSON.stringify(content[resource.uri], null, 2)} contentType="application/json" />
            </div>
          )}
        </div>
      ))}
      {resources.length === 0 && <p className="text-xs text-muted-foreground text-center py-8">No resources available</p>}
    </div>
  );
}

// ─── Prompts Panel ───────────────────────────────────────────
function PromptsPanel({ prompts, serverId }: { prompts: McpPrompt[]; serverId: string }) {
  const [expandedPrompt, setExpandedPrompt] = useState<string | null>(null);
  const [promptArgs, setPromptArgs] = useState<Record<string, string>>({});
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState<unknown>(null);

  const getPrompt = async (name: string) => {
    setExecuting(true);
    setResult(null);
    try {
      const res = await ipcClient.mcpGetPrompt(serverId, name, promptArgs);
      setResult(res);
    } catch (err: any) {
      setResult({ error: err.message });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-2">
      {prompts.map((prompt) => {
        const isExpanded = expandedPrompt === prompt.name;
        return (
          <div key={prompt.name} className="rounded-lg border border-border overflow-hidden">
            <button onClick={() => { setExpandedPrompt(isExpanded ? null : prompt.name); setPromptArgs({}); setResult(null); }}
              className="cursor-pointer w-full flex items-center gap-2 px-4 py-3 hover:bg-muted/30 text-left transition-colors">
              {isExpanded ? <ChevronDown className="size-3.5 text-muted-foreground" /> : <ChevronRight className="size-3.5 text-muted-foreground" />}
              <MessageSquare className="size-3.5 text-purple-500 shrink-0" />
              <span className="text-sm font-medium font-mono">{prompt.name}</span>
              <span className="text-xs text-muted-foreground truncate flex-1">{prompt.description}</span>
            </button>

            {isExpanded && (
              <div className="border-t border-border p-4 space-y-3 bg-muted/10">
                {prompt.arguments && prompt.arguments.length > 0 && (
                  <div className="space-y-2">
                    {prompt.arguments.map((arg) => (
                      <div key={arg.name} className="space-y-0.5">
                        <label className="text-xs font-medium">{arg.name} {arg.required && <span className="text-red-500">*</span>}</label>
                        {arg.description && <p className="text-[10px] text-muted-foreground/60">{arg.description}</p>}
                        <input value={promptArgs[arg.name] || ''} onChange={(e) => setPromptArgs({ ...promptArgs, [arg.name]: e.target.value })}
                          className="w-full h-7 px-2 rounded-md border border-input bg-background text-xs font-mono" />
                      </div>
                    ))}
                  </div>
                )}
                <button onClick={() => getPrompt(prompt.name)} disabled={executing}
                  className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-purple-500/10 text-purple-500 text-xs font-medium hover:bg-purple-500/20 disabled:opacity-50">
                  {executing ? <Loader2 className="size-3 animate-spin" /> : <MessageSquare className="size-3" />} Get Prompt
                </button>
                {result && (
                  <div className="mt-2">
                    <JsonTreeViewer body={JSON.stringify(result, null, 2)} contentType="application/json" />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {prompts.length === 0 && <p className="text-xs text-muted-foreground text-center py-8">No prompts available</p>}
    </div>
  );
}

// ─── Add Server Form ─────────────────────────────────────────
function AddServerForm({ onClose, onAdd }: { onClose: () => void; onAdd: (server: McpServerConnection) => void }) {
  const [name, setName] = useState('');
  const [transport, setTransport] = useState<'http' | 'stdio'>('http');
  const [url, setUrl] = useState('http://localhost:9100/mcp');
  const [command, setCommand] = useState('');
  const [args, setArgs] = useState('');

  const handleAdd = () => {
    if (!name.trim()) return;
    if (transport === 'http' && !url.trim()) return;
    if (transport === 'stdio' && !command.trim()) return;

    onAdd({
      id: `mcp-${Date.now()}`,
      name: name.trim(),
      transport,
      url: transport === 'http' ? url.trim() : undefined,
      command: transport === 'stdio' ? command.trim() : undefined,
      args: transport === 'stdio' && args.trim() ? args.trim().split(' ') : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center px-5 min-h-14 border-b border-border">
          <h3 className="text-base font-semibold flex-1">Add MCP Server</h3>
          <button onClick={onClose} className="cursor-pointer p-1.5 rounded-md hover:bg-muted text-muted-foreground"><X className="size-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My MCP Server" className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Transport</label>
            <div className="flex gap-2">
              <button onClick={() => setTransport('http')} className={cn('cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border', transport === 'http' ? 'border-primary bg-primary/5' : 'border-input text-muted-foreground')}>
                <Globe className="size-3" /> HTTP
              </button>
              <button onClick={() => setTransport('stdio')} className={cn('cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border', transport === 'stdio' ? 'border-primary bg-primary/5' : 'border-input text-muted-foreground')}>
                <Terminal className="size-3" /> stdio
              </button>
            </div>
          </div>
          {transport === 'http' ? (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">URL</label>
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:9100/mcp" className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono" />
            </div>
          ) : (
            <>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Command</label>
                <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="npx @modelcontextprotocol/server-filesystem" className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Arguments</label>
                <input value={args} onChange={(e) => setArgs(e.target.value)} placeholder="/path/to/directory" className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono" />
              </div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="cursor-pointer px-4 py-2 rounded-lg border border-input text-sm hover:bg-muted">Cancel</button>
            <button onClick={handleAdd} disabled={!name.trim()} className="cursor-pointer px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50">Add Server</button>
          </div>
        </div>
      </div>
    </div>
  );
}
