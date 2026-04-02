import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { Send, Loader2, X, Plus, Clock, Trash2, Save, FolderOpen, ChevronRight, ChevronDown, Copy, Download, Variable, Lock, Key, Eye, EyeOff } from 'lucide-react';
import { ipcClient } from '@/lib/ipc-client';
import { JsonTreeViewer } from '@/components/json-tree';
import { useCaptureStore } from '@/hooks/use-capture-store';
import type { ReplayResult } from '../../../shared/types';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

// ─── Constants ───────────────────────────────────────────────
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
const METHODS_WITH_BODY = ['POST', 'PUT', 'PATCH'];
const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-green-600', POST: 'bg-blue-600', PUT: 'bg-orange-600', PATCH: 'bg-purple-600', DELETE: 'bg-red-600', HEAD: 'bg-zinc-600', OPTIONS: 'bg-zinc-600',
};
const METHOD_TEXT: Record<string, string> = {
  GET: 'text-green-500', POST: 'text-blue-500', PUT: 'text-orange-500', PATCH: 'text-purple-500', DELETE: 'text-red-500', HEAD: 'text-zinc-400', OPTIONS: 'text-zinc-400',
};
const STATUS_COLOR = (code: number) => code >= 500 ? 'text-red-500 bg-red-500/10' : code >= 400 ? 'text-yellow-500 bg-yellow-500/10' : code >= 200 ? 'text-green-500 bg-green-500/10' : 'text-red-400 bg-red-400/10';

const STORAGE_KEY = 'wireflow-api-tester';

// ─── Types ───────────────────────────────────────────────────
interface HeaderEntry { key: string; value: string; enabled: boolean }
interface QueryParam { key: string; value: string; enabled: boolean }

interface SavedRequest {
  id: string;
  name: string;
  method: string;
  url: string;
  headers: HeaderEntry[];
  body: string;
  authType: AuthType;
  authToken: string;
  authUser: string;
  authPass: string;
  folder?: string;
}

interface EnvVariable { key: string; value: string }
type AuthType = 'none' | 'bearer' | 'basic' | 'api-key';
type RequestTab = 'params' | 'headers' | 'body' | 'auth';
type ResponseTab = 'body' | 'headers' | 'cookies';

// ─── Helpers ─────────────────────────────────────────────────
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function parseQueryParams(url: string): QueryParam[] {
  try {
    const u = new URL(url);
    const params: QueryParam[] = [];
    u.searchParams.forEach((value, key) => params.push({ key, value, enabled: true }));
    return params;
  } catch { return []; }
}

function buildUrlWithParams(baseUrl: string, params: QueryParam[]): string {
  try {
    const u = new URL(baseUrl.split('?')[0]);
    for (const p of params) {
      if (p.enabled && p.key.trim()) u.searchParams.set(p.key, p.value);
    }
    const qs = u.search;
    return u.origin + u.pathname + qs;
  } catch { return baseUrl; }
}

function replaceEnvVars(text: string, vars: EnvVariable[]): string {
  let result = text;
  for (const v of vars) {
    result = result.replaceAll(`{{${v.key}}}`, v.value);
  }
  return result;
}

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function saveToStorage(key: string, data: unknown): void {
  localStorage.setItem(key, JSON.stringify(data));
}

// ─── Main Page ───────────────────────────────────────────────
export default function ApiTesterPage() {
  // Request state
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('http://localhost:9089/');
  const [headers, setHeaders] = useState<HeaderEntry[]>([
    { key: 'Content-Type', value: 'application/json', enabled: true },
    { key: 'Accept', value: 'application/json', enabled: true },
  ]);
  const [queryParams, setQueryParams] = useState<QueryParam[]>([]);
  const [body, setBody] = useState('');
  const [requestTab, setRequestTab] = useState<RequestTab>('params');
  const [authType, setAuthType] = useState<AuthType>('none');
  const [authToken, setAuthToken] = useState('');
  const [authUser, setAuthUser] = useState('');
  const [authPass, setAuthPass] = useState('');

  // Response state
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ReplayResult | null>(null);
  const [responseTab, setResponseTab] = useState<ResponseTab>('body');
  const [responseTime, setResponseTime] = useState(0);

  // Collections & env
  const [savedRequests, setSavedRequests] = useState<SavedRequest[]>(() => loadFromStorage(`${STORAGE_KEY}-collections`, []));
  const [envVars, setEnvVars] = useState<EnvVariable[]>(() => loadFromStorage(`${STORAGE_KEY}-env`, [{ key: 'BASE_URL', value: 'http://localhost:9089' }]));
  const [showCollections, setShowCollections] = useState(true);
  const [showEnv, setShowEnv] = useState(false);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [saveName, setSaveName] = useState('');
  const [showSaveDialog, setShowSaveDialog] = useState(false);

  // History
  const [history, setHistory] = useState<Array<{ method: string; url: string; status: number; duration: number; timestamp: number }>>(() => loadFromStorage(`${STORAGE_KEY}-history`, []));

  // Autocomplete
  const exchanges = useCaptureStore((s) => s.exchanges);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState(-1);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  const suggestions = useMemo(() => {
    const query = url.toLowerCase().replace(/^https?:\/\//, '');
    if (!query || query.length < 2) return [];

    const seen = new Set<string>();
    const results: Array<{ method: string; url: string; source: 'captured' | 'history' | 'collection' }> = [];

    // From captured exchanges
    for (const ex of exchanges) {
      const fullUrl = ex.request.fullUrl || `http://${ex.request.host}${ex.request.path}`;
      const key = `${ex.request.method}|${fullUrl}`;
      if (seen.has(key)) continue;
      if (fullUrl.toLowerCase().includes(query) || ex.request.path.toLowerCase().includes(query)) {
        seen.add(key);
        results.push({ method: ex.request.method, url: fullUrl, source: 'captured' });
      }
    }

    // From history
    for (const h of history) {
      const key = `${h.method}|${h.url}`;
      if (seen.has(key)) continue;
      if (h.url.toLowerCase().includes(query)) {
        seen.add(key);
        results.push({ method: h.method, url: h.url, source: 'history' });
      }
    }

    // From saved collections
    for (const req of savedRequests) {
      const key = `${req.method}|${req.url}`;
      if (seen.has(key)) continue;
      if (req.url.toLowerCase().includes(query) || req.name.toLowerCase().includes(query)) {
        seen.add(key);
        results.push({ method: req.method, url: req.url, source: 'collection' });
      }
    }

    return results.slice(0, 15);
  }, [url, exchanges, history, savedRequests]);

  // Persist collections & env
  useEffect(() => { saveToStorage(`${STORAGE_KEY}-collections`, savedRequests); }, [savedRequests]);
  useEffect(() => { saveToStorage(`${STORAGE_KEY}-env`, envVars); }, [envVars]);
  useEffect(() => { saveToStorage(`${STORAGE_KEY}-history`, history); }, [history]);

  // Sync URL params
  useEffect(() => { setQueryParams(parseQueryParams(url)); }, []);

  const handleUrlChange = (newUrl: string) => {
    setUrl(newUrl);
    setQueryParams(parseQueryParams(newUrl));
  };

  const handleParamsChange = (newParams: QueryParam[]) => {
    setQueryParams(newParams);
    setUrl(buildUrlWithParams(url, newParams));
  };

  // ─── Send Request ──────────────────────────────────
  const handleSend = async () => {
    setSending(true);
    setResult(null);

    // Build headers
    const headerMap: Record<string, string> = {};
    for (const h of headers) {
      if (h.enabled && h.key.trim()) headerMap[replaceEnvVars(h.key, envVars)] = replaceEnvVars(h.value, envVars);
    }

    // Add auth headers
    if (authType === 'bearer' && authToken) {
      headerMap['Authorization'] = `Bearer ${replaceEnvVars(authToken, envVars)}`;
    } else if (authType === 'basic' && authUser) {
      headerMap['Authorization'] = `Basic ${btoa(`${replaceEnvVars(authUser, envVars)}:${replaceEnvVars(authPass, envVars)}`)}`;
    } else if (authType === 'api-key' && authToken) {
      headerMap['X-API-Key'] = replaceEnvVars(authToken, envVars);
    }

    const resolvedUrl = replaceEnvVars(buildUrlWithParams(url, queryParams), envVars);
    const payload = {
      method,
      url: resolvedUrl,
      headers: headerMap,
      body: METHODS_WITH_BODY.includes(method) && body.trim() ? replaceEnvVars(body, envVars) : undefined,
    };

    try {
      const res = await ipcClient.replayRequest(payload);
      setResult(res);
      setResponseTab('body');
      setResponseTime(res.duration);
      setHistory((prev) => [{ method, url: resolvedUrl, status: res.statusCode, duration: res.duration, timestamp: Date.now() }, ...prev].slice(0, 50));
    } catch (err: any) {
      setResult({ statusCode: 0, statusText: err.message || 'Error', headers: {}, body: err.message, duration: 0 });
    } finally {
      setSending(false);
    }
  };

  // ─── Save / Load ───────────────────────────────────
  const handleSave = () => {
    if (!saveName.trim()) return;
    const req: SavedRequest = {
      id: activeRequestId || `req-${Date.now()}`,
      name: saveName.trim(), method, url, headers, body, authType, authToken, authUser, authPass,
    };
    setSavedRequests((prev) => {
      const idx = prev.findIndex((r) => r.id === req.id);
      if (idx >= 0) { const copy = [...prev]; copy[idx] = req; return copy; }
      return [...prev, req];
    });
    setActiveRequestId(req.id);
    setShowSaveDialog(false);
    toast.success('Request saved');
  };

  const loadRequest = (req: SavedRequest) => {
    setMethod(req.method);
    setUrl(req.url);
    setHeaders(req.headers);
    setBody(req.body);
    setAuthType(req.authType);
    setAuthToken(req.authToken);
    setAuthUser(req.authUser);
    setAuthPass(req.authPass);
    setActiveRequestId(req.id);
    setQueryParams(parseQueryParams(req.url));
    setResult(null);
  };

  const deleteRequest = (id: string) => {
    setSavedRequests((prev) => prev.filter((r) => r.id !== id));
    if (activeRequestId === id) setActiveRequestId(null);
  };

  const exportCollections = () => {
    const data = JSON.stringify({ requests: savedRequests, envVars }, null, 2);
    navigator.clipboard.writeText(data);
    toast.success('Collection exported to clipboard');
  };

  return (
    <div className="flex h-[calc(100vh-100px)] gap-0 -mt-2">
      {/* ─── Sidebar: Collections ───────────────────── */}
      <div className="w-[260px] shrink-0 flex flex-col border-r border-border bg-card/50">
        {/* Collections header */}
        <div className="flex items-center justify-between px-3 h-10 border-b border-border">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Collections</span>
          <div className="flex items-center gap-0.5">
            <button onClick={exportCollections} className="cursor-pointer p-1 rounded hover:bg-muted text-muted-foreground" title="Export collection">
              <Download className="size-3" />
            </button>
            <button onClick={() => setShowEnv(!showEnv)} className={cn('cursor-pointer p-1 rounded', showEnv ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted')} title="Environment variables">
              <Variable className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Env variables panel */}
        {showEnv && (
          <div className="border-b border-border p-2 space-y-1.5 bg-muted/20">
            <div className="text-[10px] font-semibold text-muted-foreground uppercase">Environment Variables</div>
            <p className="text-[10px] text-muted-foreground/60">Use <code className="bg-muted px-1 rounded">{'{{KEY}}'}</code> in URLs, headers, body</p>
            {envVars.map((v, i) => (
              <div key={i} className="flex gap-1">
                <input value={v.key} onChange={(e) => { const c = [...envVars]; c[i] = { ...c[i], key: e.target.value }; setEnvVars(c); }} placeholder="KEY" className="flex-1 h-6 px-1.5 rounded border border-input bg-background text-[10px] font-mono" />
                <input value={v.value} onChange={(e) => { const c = [...envVars]; c[i] = { ...c[i], value: e.target.value }; setEnvVars(c); }} placeholder="value" className="flex-[2] h-6 px-1.5 rounded border border-input bg-background text-[10px] font-mono" />
                <button onClick={() => setEnvVars(envVars.filter((_, idx) => idx !== i))} className="cursor-pointer text-muted-foreground hover:text-red-500"><X className="size-3" /></button>
              </div>
            ))}
            <button onClick={() => setEnvVars([...envVars, { key: '', value: '' }])} className="cursor-pointer text-[10px] text-primary hover:underline">+ Add Variable</button>
          </div>
        )}

        {/* Saved requests list */}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {savedRequests.length === 0 && (
            <div className="text-center py-8">
              <FolderOpen className="size-6 text-muted-foreground/20 mx-auto mb-2" />
              <p className="text-[10px] text-muted-foreground">No saved requests</p>
              <p className="text-[10px] text-muted-foreground/50">Save requests to build your collection</p>
            </div>
          )}
          {savedRequests.map((req) => (
            <div
              key={req.id}
              className={cn('group flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors',
                activeRequestId === req.id ? 'bg-primary/10 text-foreground' : 'hover:bg-muted text-muted-foreground hover:text-foreground')}
              onClick={() => loadRequest(req)}
            >
              <span className={cn('shrink-0 text-[10px] font-bold w-9', METHOD_TEXT[req.method])}>{req.method}</span>
              <span className="text-xs truncate flex-1">{req.name}</span>
              <button onClick={(e) => { e.stopPropagation(); deleteRequest(req.id); }} className="cursor-pointer opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-red-500/10 hover:text-red-500 transition-opacity">
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>

        {/* History */}
        {history.length > 0 && (
          <>
            <div className="flex items-center justify-between px-3 h-8 border-t border-border">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">History</span>
              <button onClick={() => { setHistory([]); saveToStorage(`${STORAGE_KEY}-history`, []); }} className="cursor-pointer text-[10px] text-muted-foreground hover:text-red-500">Clear</button>
            </div>
            <div className="max-h-[200px] overflow-y-auto p-1.5 space-y-0.5 border-t border-border/50">
              {history.slice(0, 20).map((h, i) => (
                <button key={i} onClick={() => handleUrlChange(h.url)} className="cursor-pointer w-full flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-muted text-left">
                  <span className={cn('shrink-0 text-[9px] font-bold w-8', METHOD_TEXT[h.method])}>{h.method}</span>
                  <span className="text-[10px] font-mono truncate flex-1 text-muted-foreground">{h.url.replace(/^https?:\/\//, '')}</span>
                  <span className={cn('shrink-0 text-[9px] font-bold', h.status >= 400 ? 'text-red-500' : 'text-green-500')}>{h.status}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* ─── Main Panel ─────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* URL Bar */}
        <div className="flex items-center gap-2 px-4 h-14 border-b border-border bg-card/50">
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={cn('shrink-0 w-[100px] h-9 px-2 rounded-lg border-0 text-sm font-bold text-white', METHOD_COLORS[method])}>
            {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <div className="flex-1 relative">
            <input
              ref={urlInputRef}
              value={url}
              onChange={(e) => { handleUrlChange(e.target.value); setShowSuggestions(true); setSelectedSuggestion(-1); }}
              onFocus={() => { if (url.length >= 2) setShowSuggestions(true); }}
              onBlur={() => { setTimeout(() => setShowSuggestions(false), 200); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  if (selectedSuggestion >= 0 && selectedSuggestion < suggestions.length) {
                    const s = suggestions[selectedSuggestion];
                    handleUrlChange(s.url);
                    setMethod(s.method);
                    setShowSuggestions(false);
                    setSelectedSuggestion(-1);
                  } else {
                    setShowSuggestions(false);
                    handleSend();
                  }
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSelectedSuggestion((p) => Math.min(p + 1, suggestions.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSelectedSuggestion((p) => Math.max(p - 1, -1));
                } else if (e.key === 'Escape') {
                  setShowSuggestions(false);
                }
              }}
              placeholder="Enter URL or paste {{BASE_URL}}/api/v2/users"
              className="w-full h-9 px-3 pr-24 rounded-lg border border-input bg-background text-sm font-mono focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
              autoComplete="off"
            />
            {/* Autocomplete dropdown */}
            {showSuggestions && suggestions.length > 0 && (
              <div ref={suggestionsRef} className="absolute left-0 right-0 top-10 z-50 rounded-lg border border-border bg-card shadow-lg overflow-hidden max-h-[300px] overflow-y-auto">
                {suggestions.map((s, i) => (
                  <button
                    key={`${s.method}-${s.url}`}
                    onMouseDown={(e) => { e.preventDefault(); handleUrlChange(s.url); setMethod(s.method); setShowSuggestions(false); }}
                    className={cn('cursor-pointer w-full flex items-center gap-2 px-3 py-2 text-left transition-colors',
                      i === selectedSuggestion ? 'bg-primary/10' : 'hover:bg-muted')}
                  >
                    <span className={cn('shrink-0 text-[10px] font-bold w-10', METHOD_TEXT[s.method])}>{s.method}</span>
                    <span className="text-xs font-mono truncate flex-1">{s.url}</span>
                    <span className={cn('shrink-0 text-[9px] px-1.5 py-0.5 rounded',
                      s.source === 'captured' ? 'bg-blue-500/10 text-blue-500' :
                      s.source === 'history' ? 'bg-zinc-500/10 text-zinc-400' :
                      'bg-green-500/10 text-green-500'
                    )}>{s.source === 'captured' ? 'Captured' : s.source === 'history' ? 'History' : 'Saved'}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="absolute right-1 top-1 flex gap-1">
              <button onClick={() => { setSaveName(savedRequests.find((r) => r.id === activeRequestId)?.name || ''); setShowSaveDialog(true); }} className="cursor-pointer h-7 px-2 rounded-md border border-input text-muted-foreground hover:text-foreground hover:bg-muted text-xs inline-flex items-center gap-1 transition-colors" title="Save request">
                <Save className="size-3" />
              </button>
              <button onClick={handleSend} disabled={sending || !url.trim()} className="cursor-pointer h-7 px-4 rounded-md bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors">
                {sending ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />}
                Send
              </button>
            </div>
          </div>
        </div>

        {/* Save dialog */}
        {showSaveDialog && (
          <div className="flex items-center gap-2 px-4 py-2 bg-muted/30 border-b border-border">
            <span className="text-xs text-muted-foreground">Name:</span>
            <input value={saveName} onChange={(e) => setSaveName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }} placeholder="My Request" className="flex-1 h-7 px-2 rounded-md border border-input bg-background text-xs" autoFocus />
            <button onClick={handleSave} disabled={!saveName.trim()} className="cursor-pointer h-7 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50">Save</button>
            <button onClick={() => setShowSaveDialog(false)} className="cursor-pointer h-7 px-2 rounded-md border border-input text-xs text-muted-foreground hover:bg-muted">Cancel</button>
          </div>
        )}

        {/* Request / Response split */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Request Section */}
          <div className="shrink-0 border-b border-border">
            {/* Request tabs */}
            <div className="flex items-center px-4 h-9 border-b border-border/50 bg-muted/20">
              {(['params', 'headers', 'body', 'auth'] as RequestTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setRequestTab(tab)}
                  className={cn('cursor-pointer px-3 h-full text-xs font-medium border-b-2 transition-colors capitalize',
                    requestTab === tab ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
                >
                  {tab === 'params' ? `Params${queryParams.filter((p) => p.enabled && p.key).length ? ` (${queryParams.filter((p) => p.enabled && p.key).length})` : ''}` :
                   tab === 'headers' ? `Headers (${headers.filter((h) => h.enabled && h.key).length})` :
                   tab === 'auth' ? (authType !== 'none' ? `Auth (${authType})` : 'Auth') :
                   'Body'}
                </button>
              ))}
            </div>

            {/* Tab content */}
            <div className="px-4 py-3 max-h-[280px] overflow-y-auto">
              {requestTab === 'params' && (
                <KeyValueEditor items={queryParams} onChange={handleParamsChange} keyPlaceholder="Parameter" valuePlaceholder="Value" />
              )}

              {requestTab === 'headers' && (
                <KeyValueEditor items={headers} onChange={setHeaders} keyPlaceholder="Header" valuePlaceholder="Value" />
              )}

              {requestTab === 'body' && (
                METHODS_WITH_BODY.includes(method) ? (
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={'{\n  "key": "value"\n}'}
                    rows={8}
                    className="w-full px-3 py-2 rounded-lg border border-input bg-background text-xs font-mono resize-y focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                    spellCheck={false}
                  />
                ) : (
                  <p className="text-xs text-muted-foreground py-4 text-center">Body is not available for {method} requests</p>
                )
              )}

              {requestTab === 'auth' && (
                <AuthSection authType={authType} authToken={authToken} authUser={authUser} authPass={authPass}
                  onTypeChange={setAuthType} onTokenChange={setAuthToken} onUserChange={setAuthUser} onPassChange={setAuthPass} />
              )}
            </div>
          </div>

          {/* Response Section */}
          <div className="flex-1 flex flex-col overflow-hidden">
            {result ? (
              <>
                {/* Response status bar */}
                <div className="flex items-center gap-3 px-4 h-10 border-b border-border/50 bg-muted/20 shrink-0">
                  <span className="text-xs font-medium text-muted-foreground">Response</span>
                  <span className={cn('px-2 py-0.5 rounded text-xs font-bold', STATUS_COLOR(result.statusCode))}>
                    {result.statusCode} {result.statusText}
                  </span>
                  <span className={cn('text-xs font-mono', result.duration > 1000 ? 'text-yellow-500' : 'text-green-500')}>{formatDuration(result.duration)}</span>
                  {result.body && <span className="text-xs font-mono text-muted-foreground">{formatSize(result.body.length)}</span>}
                  <div className="flex-1" />
                  <button onClick={() => { navigator.clipboard.writeText(result.body); toast.success('Response copied'); }} className="cursor-pointer p-1 rounded hover:bg-muted text-muted-foreground" title="Copy response">
                    <Copy className="size-3.5" />
                  </button>
                  {/* Response tabs */}
                  <div className="flex gap-0.5">
                    {(['body', 'headers', 'cookies'] as ResponseTab[]).map((tab) => (
                      <button key={tab} onClick={() => setResponseTab(tab)}
                        className={cn('cursor-pointer px-2.5 py-1 rounded text-[10px] font-medium transition-colors capitalize',
                          responseTab === tab ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
                        {tab === 'headers' ? `Headers (${Object.keys(result.headers).length})` : tab}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Response content */}
                <div className="flex-1 overflow-y-auto p-4">
                  {responseTab === 'body' && (
                    result.body ? (
                      <JsonTreeViewer body={result.body} contentType={result.headers['content-type']} />
                    ) : (
                      <p className="text-xs text-muted-foreground text-center py-4">Empty response body</p>
                    )
                  )}

                  {responseTab === 'headers' && (
                    <div className="rounded-lg border border-border overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-muted/50 border-b border-border">
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground w-[200px]">Header</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(result.headers).map(([k, v]) => (
                            <tr key={k} className="border-b border-border/50 hover:bg-muted/20">
                              <td className="px-3 py-1.5 font-mono font-medium text-blue-500">{k}</td>
                              <td className="px-3 py-1.5 font-mono text-muted-foreground break-all">{v}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {responseTab === 'cookies' && (
                    <CookiesView headers={result.headers} />
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center space-y-2">
                  <Send className="size-10 text-muted-foreground/15 mx-auto" />
                  <p className="text-sm text-muted-foreground">Enter a URL and click Send</p>
                  <p className="text-xs text-muted-foreground/50">Response will appear here</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Key-Value Editor (Params / Headers) ─────────────────────
function KeyValueEditor({ items, onChange, keyPlaceholder, valuePlaceholder }: {
  items: Array<{ key: string; value: string; enabled: boolean }>;
  onChange: (items: Array<{ key: string; value: string; enabled: boolean }>) => void;
  keyPlaceholder: string;
  valuePlaceholder: string;
}) {
  const update = (i: number, field: string, val: string | boolean) => {
    const copy = [...items];
    copy[i] = { ...copy[i], [field]: val };
    onChange(copy);
  };
  const remove = (i: number) => onChange(items.filter((_, idx) => idx !== i));
  const add = () => onChange([...items, { key: '', value: '', enabled: true }]);

  return (
    <div className="space-y-1.5">
      {items.length > 0 && (
        <div className="grid grid-cols-[28px_1fr_1fr_28px] gap-1.5 text-[10px] font-medium text-muted-foreground uppercase px-0.5">
          <span></span><span>{keyPlaceholder}</span><span>{valuePlaceholder}</span><span></span>
        </div>
      )}
      {items.map((item, i) => (
        <div key={i} className="grid grid-cols-[28px_1fr_1fr_28px] gap-1.5 items-center">
          <label className="flex items-center justify-center">
            <input type="checkbox" checked={item.enabled} onChange={(e) => update(i, 'enabled', e.target.checked)} className="size-3.5 rounded border-input accent-primary" />
          </label>
          <input value={item.key} onChange={(e) => update(i, 'key', e.target.value)} placeholder={keyPlaceholder} className={cn('h-7 px-2 rounded-md border border-input bg-background text-xs font-mono', !item.enabled && 'opacity-40')} />
          <input value={item.value} onChange={(e) => update(i, 'value', e.target.value)} placeholder={valuePlaceholder} className={cn('h-7 px-2 rounded-md border border-input bg-background text-xs font-mono', !item.enabled && 'opacity-40')} />
          <button onClick={() => remove(i)} className="cursor-pointer flex items-center justify-center text-muted-foreground/40 hover:text-red-500 transition-colors"><X className="size-3" /></button>
        </div>
      ))}
      <button onClick={add} className="cursor-pointer inline-flex items-center gap-1 text-[10px] text-primary hover:underline mt-1">
        <Plus className="size-2.5" /> Add
      </button>
    </div>
  );
}

// ─── Auth Section ────────────────────────────────────────────
function AuthSection({ authType, authToken, authUser, authPass, onTypeChange, onTokenChange, onUserChange, onPassChange }: {
  authType: AuthType; authToken: string; authUser: string; authPass: string;
  onTypeChange: (t: AuthType) => void; onTokenChange: (v: string) => void; onUserChange: (v: string) => void; onPassChange: (v: string) => void;
}) {
  const [showPass, setShowPass] = useState(false);

  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-2 block">Type</label>
        <div className="flex gap-1.5">
          {([['none', 'None'], ['bearer', 'Bearer Token'], ['basic', 'Basic Auth'], ['api-key', 'API Key']] as const).map(([value, label]) => (
            <button
              key={value}
              onClick={() => onTypeChange(value)}
              className={cn('cursor-pointer px-3 py-1.5 rounded-md text-xs font-medium border transition-colors',
                authType === value ? 'border-primary bg-primary/5 text-foreground' : 'border-input text-muted-foreground hover:bg-muted')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {authType === 'bearer' && (
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Token</label>
          <div className="flex gap-1.5">
            <Key className="size-4 text-muted-foreground shrink-0 mt-1.5" />
            <input value={authToken} onChange={(e) => onTokenChange(e.target.value)} placeholder="Enter token or {{TOKEN}}" className="flex-1 h-8 px-2 rounded-md border border-input bg-background text-xs font-mono" />
          </div>
          <p className="text-[10px] text-muted-foreground/50 mt-1">Will be sent as: Authorization: Bearer &lt;token&gt;</p>
        </div>
      )}

      {authType === 'basic' && (
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Username</label>
            <input value={authUser} onChange={(e) => onUserChange(e.target.value)} placeholder="username" className="w-full h-8 px-2 rounded-md border border-input bg-background text-xs font-mono" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Password</label>
            <div className="relative">
              <input type={showPass ? 'text' : 'password'} value={authPass} onChange={(e) => onPassChange(e.target.value)} placeholder="password" className="w-full h-8 px-2 pr-8 rounded-md border border-input bg-background text-xs font-mono" />
              <button onClick={() => setShowPass(!showPass)} className="cursor-pointer absolute right-1.5 top-1.5 text-muted-foreground">
                {showPass ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {authType === 'api-key' && (
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1.5 block">API Key</label>
          <div className="flex gap-1.5">
            <Lock className="size-4 text-muted-foreground shrink-0 mt-1.5" />
            <input value={authToken} onChange={(e) => onTokenChange(e.target.value)} placeholder="Enter API key" className="flex-1 h-8 px-2 rounded-md border border-input bg-background text-xs font-mono" />
          </div>
          <p className="text-[10px] text-muted-foreground/50 mt-1">Will be sent as: X-API-Key: &lt;key&gt;</p>
        </div>
      )}

      {authType === 'none' && (
        <p className="text-xs text-muted-foreground py-2">No authentication will be added to the request.</p>
      )}
    </div>
  );
}

// ─── Cookies View ────────────────────────────────────────────
function CookiesView({ headers }: { headers: Record<string, string> }) {
  const cookies: Array<{ name: string; value: string; attrs: string }> = [];
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'set-cookie') {
      for (const cookie of v.split(/,(?=\s*\w+=)/)) {
        const parts = cookie.trim().split(';');
        const [name, ...rest] = parts[0].split('=');
        cookies.push({ name: name.trim(), value: rest.join('='), attrs: parts.slice(1).join(';').trim() });
      }
    }
  }

  if (cookies.length === 0) {
    return <p className="text-xs text-muted-foreground text-center py-4">No cookies in response</p>;
  }

  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-muted/50 border-b border-border">
            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Name</th>
            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Value</th>
            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Attributes</th>
          </tr>
        </thead>
        <tbody>
          {cookies.map((c, i) => (
            <tr key={i} className="border-b border-border/50">
              <td className="px-3 py-1.5 font-mono font-medium text-orange-500">{c.name}</td>
              <td className="px-3 py-1.5 font-mono text-muted-foreground break-all">{c.value}</td>
              <td className="px-3 py-1.5 font-mono text-muted-foreground/60 text-[10px]">{c.attrs}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
