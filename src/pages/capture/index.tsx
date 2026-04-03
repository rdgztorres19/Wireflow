import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Radio, Square, Trash2, Search, ArrowDown, Copy, X, Shield, Info, Save, Star, Bell, GitCompare, Play, FileJson, FileText, StickyNote, Filter, BarChart3, Clock, Regex, Server, Loader2, Plug } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { cn } from '@/lib/utils';
import { ipcClient } from '@/lib/ipc-client';
import { useCaptureStore } from '@/hooks/use-capture-store';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { JsonTreeViewer } from '@/components/json-tree';
import { RequestDiff } from '@/components/request-diff';
import { RequestTimeline } from '@/components/request-timeline';
import { RequestChainView } from '@/components/request-chain';
import { CorrelationTracker } from '@/components/correlation-tracker';
import { generateJestTest, generateCurlScript } from '@/lib/test-generator';
import { generateCurlChainScript } from '@/lib/curl-chain-generator';
import { EndpointStats } from '@/components/endpoint-stats';
import { ProcessLogViewerButton } from '@/components/process-log-viewer';
import type { CapturedExchange, MachineConnection, ApiTarget, SavedFilter, ReplayResult, ProcessDetail, ProcessLogResult } from '../../../shared/types';
import { toast } from 'sonner';

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-green-500/10 text-green-600 dark:text-green-400',
  POST: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  PUT: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
  DELETE: 'bg-red-500/10 text-red-600 dark:text-red-400',
  PATCH: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  HEAD: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400',
  OPTIONS: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400',
};

const STATUS_COLORS: Record<string, string> = {
  '2': 'bg-green-500/10 text-green-600 dark:text-green-400',
  '3': 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  '4': 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
  '5': 'bg-red-500/10 text-red-600 dark:text-red-400',
};

// Simple beep for error notifications
function playErrorBeep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 800;
    gain.gain.value = 0.1;
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  } catch { /* ignore */ }
}

type ViewMode = 'table' | 'timeline' | 'stats' | 'chains' | 'transactions' | 'mcp';

export default function CapturePage() {
  const store = useCaptureStore();
  const exchanges = store.exchanges;
  const [connections, setConnections] = useState<MachineConnection[]>([]);
  const [targets, setTargets] = useState<ApiTarget[]>([]);
  const [selectedMachines, setSelectedMachines] = useState<string[]>([]);
  const [selectedExchange, setSelectedExchange] = useState<CapturedExchange | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [methodFilter, setMethodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [regexMode, setRegexMode] = useState(false);
  const [bookmarkFilter, setBookmarkFilter] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [diffSelection, setDiffSelection] = useState<string[]>([]);
  const [showDiff, setShowDiff] = useState(false);
  const [replayResult, setReplayResult] = useState<ReplayResult | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [editingNotes, setEditingNotes] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ipcClient.listConnections().then(setConnections);
    ipcClient.listTargets().then(setTargets);
    ipcClient.listFilters().then(setSavedFilters);

    ipcClient.onCaptureRequest((exchange) => {
      const ex = exchange as CapturedExchange;
      const current = useCaptureStore.getState();
      current.addExchange(ex);

      // Error notifications
      if (current.notificationsEnabled && ex.response && ex.response.statusCode >= 400) {
        const shouldNotify = current.notifyOn === 'both' ||
          (current.notifyOn === '4xx' && ex.response.statusCode < 500) ||
          (current.notifyOn === '5xx' && ex.response.statusCode >= 500);
        if (shouldNotify) {
          toast.error(`${ex.request.method} ${ex.request.path} - ${ex.response.statusCode}`, { duration: 5000 });
          if (current.soundEnabled) playErrorBeep();
        }
      }
    });

    ipcClient.onCaptureError((error) => {
      const msg = error as string;
      if (msg === '__CAPTURE_STARTED__') {
        toast.success('Capture started');
        return;
      }
      if (msg.includes('canceled')) {
        toast.error('Capture canceled');
        return;
      }
      toast.error(`Capture: ${msg}`);
    });

    return () => { ipcClient.removeAllCaptureListeners(); };
  }, []);

  // Auto-scroll is now handled by VirtualTable component

  // Keyboard shortcuts
  const filteredExchanges = useMemo(() => {
    return exchanges.filter((ex) => {
      if (methodFilter && ex.request.method !== methodFilter) return false;
      if (statusFilter && ex.response && String(ex.response.statusCode)[0] !== statusFilter) return false;
      if (statusFilter && !ex.response) return false;
      if (bookmarkFilter && !ex.bookmarked) return false;
      if (!searchQuery) return true;
      const q = searchQuery;
      if (regexMode) {
        try {
          const re = new RegExp(q, 'i');
          return re.test(ex.request.fullUrl) || re.test(ex.request.body || '') || re.test(ex.response?.body || '') || re.test(ex.notes || '');
        } catch { return true; }
      }
      const ql = q.toLowerCase();
      return ex.request.fullUrl.toLowerCase().includes(ql) || ex.request.sourceIp.includes(ql) ||
        (ex.request.body && ex.request.body.toLowerCase().includes(ql)) ||
        (ex.response?.body && ex.response.body.toLowerCase().includes(ql)) ||
        (ex.notes && ex.notes.toLowerCase().includes(ql)) ||
        (ex.sourceProcess?.name.toLowerCase().includes(ql));
    });
  }, [exchanges, methodFilter, statusFilter, bookmarkFilter, searchQuery, regexMode]);

  const handleStart = async () => {
    if (selectedMachines.length === 0) { toast.error('Select at least one machine'); return; }
    for (const machineId of selectedMachines) {
      store.setCapturing(machineId, true);
      await ipcClient.startCapture({ machineId, targets: targets.filter((t) => t.enabled), maxBodySize: 1024 * 1024, captureResponse: true });
    }
  };

  const handleStop = async () => {
    for (const machineId of store.capturingMachines) {
      await ipcClient.stopCapture(machineId);
      store.setCapturing(machineId, false);
    }
    toast.success('Capture stopped');
  };

  const handleClear = () => { store.clearExchanges(); setSelectedExchange(null); };

  const handleSaveSession = useCallback(async () => {
    if (exchanges.length === 0) { toast.error('No requests to save'); return; }
    const session = {
      id: `session-${Date.now()}`, name: `Capture ${new Date().toLocaleString()}`,
      startTime: exchanges[0].timestamp, endTime: exchanges[exchanges.length - 1].timestamp,
      machineId: selectedMachines[0] || '', machineName: connections.find((c) => c.id === selectedMachines[0])?.name || 'Mixed',
      exchangeCount: exchanges.length, targets: targets.filter((t) => t.enabled).map((t) => t.pattern),
    };
    await ipcClient.saveSession(session, exchanges);
    toast.success(`Session saved with ${exchanges.length} requests`);
  }, [exchanges, selectedMachines, connections, targets]);

  const generateCurl = (ex: CapturedExchange): string => {
    let curl = `curl -X ${ex.request.method} '${ex.request.fullUrl}'`;
    for (const [key, value] of Object.entries(ex.request.headers)) {
      if (['host', 'connection', 'accept-encoding'].includes(key)) continue;
      curl += ` \\\n  -H '${key}: ${value}'`;
    }
    if (ex.request.body) curl += ` \\\n  -d '${ex.request.body}'`;
    return curl;
  };

  const handleReplay = async (ex: CapturedExchange) => {
    setReplayLoading(true);
    const result = await ipcClient.replayRequest({ method: ex.request.method, url: ex.request.fullUrl, headers: ex.request.headers, body: ex.request.body });
    setReplayResult(result);
    setReplayLoading(false);
    toast.success(`Replay: ${result.statusCode} in ${result.duration}ms`);
  };

  const handleSaveFilter = async () => {
    const name = prompt('Filter name:');
    if (!name) return;
    const filter: SavedFilter = { id: `filter-${Date.now()}`, name, searchQuery, methodFilter, statusFilter, regexMode };
    await ipcClient.saveFilter(filter);
    setSavedFilters((prev) => [...prev, filter]);
    toast.success('Filter saved');
  };

  const applyFilter = (f: SavedFilter) => { setSearchQuery(f.searchQuery); setMethodFilter(f.methodFilter); setStatusFilter(f.statusFilter); setRegexMode(f.regexMode); };

  const handleMachineToggle = (id: string) => {
    setSelectedMachines((prev) => prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]);
  };

  useKeyboardShortcuts({
    onSearch: () => searchRef.current?.focus(),
    onEscape: () => { setSelectedExchange(null); setSearchQuery(''); setShowDiff(false); },
    onArrowUp: () => setSelectedIndex((prev) => Math.max(0, prev - 1)),
    onArrowDown: () => setSelectedIndex((prev) => Math.min(filteredExchanges.length - 1, prev + 1)),
    onEnter: () => { if (selectedIndex >= 0 && filteredExchanges[selectedIndex]) setSelectedExchange(filteredExchanges[selectedIndex]); },
    onBookmark: () => { if (selectedExchange) store.toggleBookmark(selectedExchange.id); },
    onCopyCurl: () => { if (selectedExchange) { navigator.clipboard.writeText(generateCurl(selectedExchange)); toast.success('cURL copied'); } },
    onSave: handleSaveSession,
  });

  // Diff
  const diffExchanges = diffSelection.map((id) => exchanges.find((e) => e.id === id)).filter(Boolean) as CapturedExchange[];

  return (
    <div className="container-fluid space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Capture</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Passive HTTP traffic sniffing</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className={cn('size-2 rounded-full', store.isCapturing ? 'bg-green-500 animate-pulse' : 'bg-zinc-500')} />
          {store.isCapturing ? 'Sniffing...' : 'Idle'}
          <span className="ml-2 font-mono">{exchanges.length} reqs</span>
          {store.errorCount > 0 && <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/10 text-red-500">{store.errorCount} errors</span>}
        </div>
      </div>

      {/* Info banners */}
      {!store.isCapturing && exchanges.length === 0 && (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
          <Info className="size-4 text-muted-foreground shrink-0 mt-0.5" />
          <div className="text-xs text-muted-foreground space-y-1">
            <p className="font-medium text-sm text-foreground">How it works</p>
            <p>1. Select machines and click <strong>Start</strong></p>
            <p>2. macOS asks for admin password / SSH connects automatically</p>
            <p>3. All HTTP traffic appears here in real-time</p>
            <p className="text-muted-foreground/60 mt-1">Shortcuts: Ctrl+K search, Arrows navigate, B bookmark, Esc close, Ctrl+S save</p>
          </div>
        </div>
      )}

      {store.isCapturing && (
        <div className="flex items-center gap-3 rounded-lg border border-green-500/20 bg-green-500/5 px-4 py-2">
          <Shield className="size-4 text-green-500 shrink-0 animate-pulse" />
          <div className="text-sm text-green-600 dark:text-green-400">Sniffing traffic on {store.capturingMachines.length} machine(s)...</div>
        </div>
      )}

      {/* Toolbar Row 1: Capture controls */}
      <div className="rounded-lg border border-border bg-card p-3 space-y-3">
        {/* Machine selection + Start/Stop */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-xs font-medium text-muted-foreground shrink-0">Machine:</span>
            {connections.length > 0 ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                {connections.map((c) => (
                  <label key={c.id} className={cn('cursor-pointer inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium border-2 transition-all', selectedMachines.includes(c.id) ? 'border-green-500 bg-green-500/10 text-green-600 dark:text-green-400' : 'border-border bg-background text-muted-foreground hover:border-muted-foreground/40')}>
                    <input type="checkbox" className="sr-only" checked={selectedMachines.includes(c.id)} onChange={() => handleMachineToggle(c.id)} disabled={store.isCapturing} />
                    <span className={cn('size-2 rounded-full transition-colors', selectedMachines.includes(c.id) ? 'bg-green-500' : 'bg-zinc-500')} />
                    {c.name}
                    <span className="text-[10px] opacity-60">({c.type})</span>
                  </label>
                ))}
              </div>
            ) : (
              <a href="#/connections" className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium border-2 border-dashed border-border text-muted-foreground hover:border-primary hover:text-primary transition-colors">
                <Server className="size-3" />
                Add a connection first
              </a>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!store.isCapturing ? (
              <button className="cursor-pointer inline-flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-semibold bg-green-600 text-white hover:bg-green-700 shadow-sm transition-colors" onClick={handleStart} disabled={selectedMachines.length === 0}>
                <Radio className="size-4" />Start Capture
              </button>
            ) : (
              <button className="cursor-pointer inline-flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700 shadow-sm transition-colors" onClick={handleStop}>
                <Square className="size-4" />Stop
              </button>
            )}
            <button className="cursor-pointer inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium border border-input bg-background hover:bg-accent shadow-xs transition-colors" onClick={handleClear} title="Clear all requests">
              <Trash2 className="size-3.5" />Clear
            </button>
            {exchanges.length > 0 && (
              <button className="cursor-pointer inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium border border-input bg-background hover:bg-accent shadow-xs transition-colors" onClick={handleSaveSession} title="Save current capture as session">
                <Save className="size-3.5" />Save
              </button>
            )}
          </div>
        </div>

        {/* Views + Filters + Search */}
        <div className="flex items-center gap-2">
          {/* View mode tabs */}
          <div className="flex rounded-lg border border-input overflow-hidden">
            {([['table', 'Table'], ['timeline', 'Timeline'], ['stats', 'Stats'], ['chains', 'Chains'], ['transactions', 'Txns'], ['mcp', 'MCP']] as [ViewMode, string][]).map(([mode, label]) => (
              <button key={mode} className={cn('cursor-pointer h-7 px-3 text-[11px] font-medium transition-colors', viewMode === mode ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-accent')} onClick={() => setViewMode(mode)}>{label}</button>
            ))}
          </div>

          <div className="w-px h-5 bg-border" />

          {/* Filters */}
          <select className="h-7 px-2 text-[11px] rounded-md border border-input bg-background" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
            <option value="">All methods</option>
            {['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>

          <select className="h-7 px-2 text-[11px] rounded-md border border-input bg-background" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All status</option>
            <option value="2">2xx</option><option value="3">3xx</option><option value="4">4xx</option><option value="5">5xx</option>
          </select>

          <button className={cn('cursor-pointer size-7 rounded-md flex items-center justify-center border transition-colors', bookmarkFilter ? 'bg-yellow-500/10 text-yellow-500 border-yellow-500/30' : 'border-input text-muted-foreground hover:bg-accent')} onClick={() => setBookmarkFilter(!bookmarkFilter)} title="Show bookmarked only">
            <Star className="size-3" />
          </button>

          {savedFilters.length > 0 && (
            <select className="h-7 px-2 text-[11px] rounded-md border border-input bg-background" value="" onChange={(e) => { const f = savedFilters.find((sf) => sf.id === e.target.value); if (f) applyFilter(f); }}>
              <option value="">Saved filters</option>
              {savedFilters.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          )}

          {/* Diff/Flow buttons */}
          {diffSelection.length === 2 && (
            <>
              <div className="w-px h-5 bg-border" />
              <button className="cursor-pointer inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-700" onClick={() => setShowDiff(true)}>
                <GitCompare className="size-3" />Diff
              </button>
              <button className="cursor-pointer inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-medium bg-violet-600 text-white hover:bg-violet-700" onClick={() => {
                const selected = diffSelection.map((id) => exchanges.find((e) => e.id === id)).filter(Boolean) as CapturedExchange[];
                const script = generateCurlChainScript(selected);
                navigator.clipboard.writeText(script);
                toast.success(`Flow script with ${selected.length} steps copied to clipboard`);
              }}>Flow Script</button>
            </>
          )}

          <div className="flex-1" />

          {/* Search */}
          <div className="flex items-center gap-1 h-7 px-2.5 rounded-md border border-input bg-background min-w-[200px]">
            <Search className="size-3 text-muted-foreground" />
            <input ref={searchRef} className="bg-transparent text-[11px] outline-none flex-1" placeholder={regexMode ? 'Regex...' : 'Search URL, body, IP...'} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
            {searchQuery && <button className="cursor-pointer" onClick={() => setSearchQuery('')}><X className="size-2.5 text-muted-foreground" /></button>}
            <button className={cn('cursor-pointer p-0.5 rounded', regexMode ? 'text-blue-500' : 'text-muted-foreground/30')} onClick={() => setRegexMode(!regexMode)} title="Toggle regex mode">
              <Regex className="size-2.5" />
            </button>
          </div>

          {searchQuery && (
            <button className="cursor-pointer inline-flex items-center gap-1 h-7 px-2 rounded-md text-[10px] border border-input bg-background hover:bg-accent" onClick={handleSaveFilter} title="Save current filter">
              <Filter className="size-2.5" />Save
            </button>
          )}

          <button className={cn('cursor-pointer size-7 rounded-md flex items-center justify-center border transition-colors', autoScroll ? 'bg-primary text-primary-foreground border-primary' : 'border-input text-muted-foreground hover:bg-accent')} onClick={() => setAutoScroll(!autoScroll)} title="Auto-scroll to latest">
            <ArrowDown className="size-3" />
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex gap-4" style={{ height: 'calc(100vh - 310px)' }}>
        <div className="flex-1 rounded-xl border border-border bg-card shadow-xs overflow-hidden flex flex-col">
          {viewMode === 'table' && (
            <>
              <div className="grid grid-cols-[30px_80px_60px_1fr_90px_70px_60px_50px] gap-1.5 px-3 py-2 bg-muted/50 border-b border-border text-[10px] font-medium text-muted-foreground uppercase">
                <span></span><span>Time</span><span>Method</span><span>URL</span><span>Source</span><span>Status</span><span>Dur.</span><span>Size</span>
              </div>
              <VirtualTable
                exchanges={filteredExchanges}
                selectedId={selectedExchange?.id}
                selectedIndex={selectedIndex}
                diffSelection={diffSelection}
                isCapturing={store.isCapturing}
                autoScroll={autoScroll}
                onSelect={(ex, idx) => { setSelectedExchange(ex); setSelectedIndex(idx); }}
                onToggleBookmark={(id) => store.toggleBookmark(id)}
                onToggleDiff={(id) => setDiffSelection((prev) => prev.includes(id) ? prev.filter((i) => i !== id) : [...prev.slice(-1), id])}
              />
            </>
          )}

          {viewMode === 'timeline' && (
            <div className="flex-1 overflow-y-auto p-4">
              <RequestTimeline exchanges={filteredExchanges} onSelect={setSelectedExchange} selectedId={selectedExchange?.id} />
            </div>
          )}

          {viewMode === 'stats' && (
            <div className="flex-1 overflow-y-auto p-4">
              <EndpointStats onFilterEndpoint={(ep) => setSearchQuery(ep)} />
            </div>
          )}

          {viewMode === 'chains' && (
            <div className="flex-1 overflow-y-auto p-4">
              <RequestChainView exchanges={filteredExchanges} onSelect={setSelectedExchange} />
            </div>
          )}

          {viewMode === 'transactions' && (
            <div className="flex-1 overflow-y-auto p-4">
              <CorrelationTracker exchanges={filteredExchanges} onSelect={setSelectedExchange} />
            </div>
          )}

          {viewMode === 'mcp' && (
            <div className="flex-1 overflow-y-auto p-4">
              <McpTrafficView exchanges={filteredExchanges} onSelect={setSelectedExchange} />
            </div>
          )}
        </div>

        {/* Detail Panel */}
        {selectedExchange && (
          <div className="w-[440px] shrink-0 rounded-xl border border-border bg-card shadow-xs overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-2 border-b border-border">
              <h3 className="text-sm font-semibold">Detail</h3>
              <div className="flex items-center gap-0.5">
                <button className="cursor-pointer size-7 rounded flex items-center justify-center text-muted-foreground hover:bg-accent" onClick={() => { navigator.clipboard.writeText(generateCurl(selectedExchange)); toast.success('cURL copied'); }} title="Copy as cURL command"><Copy className="size-3.5" /></button>
                <button className="cursor-pointer size-7 rounded flex items-center justify-center text-muted-foreground hover:bg-accent" onClick={() => { navigator.clipboard.writeText(JSON.stringify(selectedExchange, null, 2)); toast.success('JSON copied'); }} title="Copy full request/response as JSON"><FileJson className="size-3.5" /></button>
                <button className={cn('cursor-pointer size-7 rounded flex items-center justify-center hover:bg-accent', replayLoading ? 'text-yellow-500 animate-pulse' : 'text-muted-foreground')} onClick={() => handleReplay(selectedExchange)} title="Replay: re-send this request and show the response"><Play className="size-3.5" /></button>
                <button className="cursor-pointer size-7 rounded flex items-center justify-center text-muted-foreground hover:bg-accent" onClick={() => { navigator.clipboard.writeText(generateJestTest(selectedExchange)); toast.success('Jest test copied'); }} title="Generate Jest test and copy to clipboard"><FileText className="size-3.5" /></button>
                <button className="cursor-pointer size-7 rounded flex items-center justify-center text-muted-foreground hover:bg-accent" onClick={() => setSelectedExchange(null)} title="Close detail panel"><X className="size-3.5" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* Method + Status */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className={cn('inline-flex items-center px-2 py-1 rounded text-xs font-bold', METHOD_COLORS[selectedExchange.request.method])}>{selectedExchange.request.method}</span>
                  {selectedExchange.response ? (
                    <span className={cn('inline-flex items-center px-2 py-1 rounded text-xs font-bold', STATUS_COLORS[String(selectedExchange.response.statusCode)[0]])}>{selectedExchange.response.statusCode} {selectedExchange.response.statusText}</span>
                  ) : <span className="text-xs text-muted-foreground">Pending</span>}
                  {selectedExchange.response && <span className="text-xs text-muted-foreground font-mono ml-auto">{selectedExchange.response.duration}ms</span>}
                </div>
                <div className="text-xs font-mono break-all text-foreground bg-muted/50 rounded p-2 border border-border/50">{selectedExchange.request.fullUrl}</div>
              </div>

              {/* Notes */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <h4 className="text-[10px] font-semibold text-muted-foreground uppercase">Notes</h4>
                  {editingNotes !== selectedExchange.id ? (
                    <button className="cursor-pointer text-[10px] text-muted-foreground hover:text-foreground" onClick={() => { setEditingNotes(selectedExchange.id); setNoteText(selectedExchange.notes || ''); }}>
                      {selectedExchange.notes ? 'Edit' : 'Add note'}
                    </button>
                  ) : (
                    <button className="cursor-pointer text-[10px] text-blue-500" onClick={() => { store.setNotes(selectedExchange.id, noteText); setEditingNotes(null); toast.success('Note saved'); }}>Save</button>
                  )}
                </div>
                {editingNotes === selectedExchange.id ? (
                  <textarea className="w-full bg-muted/30 border border-border/50 rounded p-2 text-xs font-mono resize-none h-16 outline-none focus:border-ring" value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Add a note..." autoFocus />
                ) : selectedExchange.notes ? (
                  <div className="bg-yellow-500/5 border border-yellow-500/20 rounded p-2 text-xs">{selectedExchange.notes}</div>
                ) : null}
              </div>

              {/* Source Process */}
              {selectedExchange.sourceProcess && (
                <Section title="Source Process">
                  <div className="grid grid-cols-[80px_1fr] gap-1 text-xs">
                    <span className="text-muted-foreground">Process</span><span className="font-mono font-bold text-violet-500">{selectedExchange.sourceProcess.name}</span>
                    <span className="text-muted-foreground">PID</span>
                    <span className="font-mono flex items-center gap-1.5">
                      {selectedExchange.sourceProcess.pid}
                      <ProcessInfoButton pid={selectedExchange.sourceProcess.pid} machineId={selectedExchange.machineId} />
                      <ProcessLogViewerButton pid={selectedExchange.sourceProcess.pid} machineId={selectedExchange.machineId} processName={selectedExchange.sourceProcess.name} />
                    </span>
                  </div>
                </Section>
              )}
              {/* Auto-fetch logs on error responses */}
              {selectedExchange.response && selectedExchange.response.statusCode >= 400 && (
                <ErrorLogSection exchange={selectedExchange} />
              )}

              {/* General */}
              <Section title="General">
                <div className="grid grid-cols-[80px_1fr] gap-1 text-xs">
                  <span className="text-muted-foreground">Host</span><span className="font-mono">{selectedExchange.request.host}</span>
                  <span className="text-muted-foreground">Source</span><span className="font-mono">{selectedExchange.request.sourceIp}:{selectedExchange.request.sourcePort}</span>
                  <span className="text-muted-foreground">Dest</span><span className="font-mono">{selectedExchange.request.destIp}:{selectedExchange.request.destPort}</span>
                  <span className="text-muted-foreground">Protocol</span><span className="font-mono">HTTP/{selectedExchange.request.protocol}</span>
                </div>
              </Section>

              {/* Query Params */}
              {Object.keys(selectedExchange.request.queryParams).length > 0 && (
                <Section title={`Query Params (${Object.keys(selectedExchange.request.queryParams).length})`}>
                  <div className="space-y-0.5">{Object.entries(selectedExchange.request.queryParams).map(([k, v]) => (
                    <div key={k} className="flex text-xs gap-1"><span className="text-purple-500 font-mono font-medium shrink-0">{k}</span><span className="text-muted-foreground">=</span><span className="font-mono break-all">{v}</span></div>
                  ))}</div>
                </Section>
              )}

              {/* Request Headers */}
              {Object.keys(selectedExchange.request.headers).length > 0 && (
                <Section title={`Request Headers (${Object.keys(selectedExchange.request.headers).length})`}>
                  <Headers headers={selectedExchange.request.headers} color="text-blue-500" />
                </Section>
              )}

              {/* Request Body - JSON Tree */}
              {selectedExchange.request.body && (
                <Section title="Request Body">
                  <JsonTreeViewer body={selectedExchange.request.body} contentType={selectedExchange.request.contentType} />
                </Section>
              )}

              {/* Response Headers */}
              {selectedExchange.response && Object.keys(selectedExchange.response.headers).length > 0 && (
                <Section title={`Response Headers (${Object.keys(selectedExchange.response.headers).length})`}>
                  <Headers headers={selectedExchange.response.headers} color="text-green-500" />
                </Section>
              )}

              {/* Response Body - JSON Tree */}
              {selectedExchange.response?.body && (
                <Section title={`Response Body${selectedExchange.response.contentLength ? ` (${formatBytes(selectedExchange.response.contentLength)})` : ''}`}>
                  <JsonTreeViewer body={selectedExchange.response.body} contentType={selectedExchange.response.contentType} />
                </Section>
              )}

              {/* Replay Result */}
              {replayResult && (
                <Section title={`Replay Result (${replayResult.statusCode} - ${replayResult.duration}ms)`}>
                  <JsonTreeViewer body={replayResult.body} contentType={replayResult.headers['content-type']} />
                </Section>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Diff Modal */}
      {showDiff && diffExchanges.length === 2 && (
        <RequestDiff left={diffExchanges[0]} right={diffExchanges[1]} onClose={() => setShowDiff(false)} />
      )}
    </div>
  );
}

function VirtualTable({ exchanges, selectedId, selectedIndex, diffSelection, isCapturing, autoScroll, onSelect, onToggleBookmark, onToggleDiff }: {
  exchanges: CapturedExchange[];
  selectedId?: string;
  selectedIndex: number;
  diffSelection: string[];
  isCapturing: boolean;
  autoScroll: boolean;
  onSelect: (ex: CapturedExchange, idx: number) => void;
  onToggleBookmark: (id: string) => void;
  onToggleDiff: (id: string) => void;
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  const ROW_HEIGHT = 32;

  const virtualizer = useVirtualizer({
    count: exchanges.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  // Auto-scroll to bottom when new items arrive
  useEffect(() => {
    if (autoScroll && exchanges.length > 0) {
      virtualizer.scrollToIndex(exchanges.length - 1, { align: 'end' });
    }
  }, [exchanges.length, autoScroll, virtualizer]);

  if (exchanges.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-16 text-center">
        <Radio className="size-8 text-muted-foreground/20 mb-2" />
        <p className="text-sm text-muted-foreground">{isCapturing ? 'Listening...' : 'Start a capture'}</p>
      </div>
    );
  }

  return (
    <div ref={parentRef} className="flex-1 overflow-y-auto">
      <div style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}>
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const ex = exchanges[virtualRow.index];
          const idx = virtualRow.index;
          return (
            <div
              key={ex.id}
              data-index={virtualRow.index}
              style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: `${ROW_HEIGHT}px`, transform: `translateY(${virtualRow.start}px)` }}
              className={cn(
                'grid grid-cols-[30px_80px_60px_1fr_90px_70px_60px_50px] gap-1.5 px-3 items-center border-b border-border/30 text-xs cursor-pointer hover:bg-accent/50 transition-colors',
                selectedId === ex.id && 'bg-accent',
                selectedIndex === idx && 'ring-1 ring-primary/30',
                ex.response && ex.response.statusCode >= 500 && 'bg-red-500/5',
              )}
              onClick={() => onSelect(ex, idx)}
            >
              <span className="flex items-center gap-0.5">
                <button className="cursor-pointer" onClick={(e) => { e.stopPropagation(); onToggleBookmark(ex.id); }}>
                  <Star className={cn('size-3', ex.bookmarked ? 'fill-yellow-500 text-yellow-500' : 'text-muted-foreground/30')} />
                </button>
                <input type="checkbox" className="size-3 accent-blue-500" checked={diffSelection.includes(ex.id)} onChange={(e) => { e.stopPropagation(); onToggleDiff(ex.id); }} />
              </span>
              <span className="text-muted-foreground font-mono truncate">{new Date(ex.timestamp).toLocaleTimeString()}</span>
              <span><span className={cn('inline-flex items-center px-1 py-0.5 rounded text-[9px] font-bold', METHOD_COLORS[ex.request.method] || 'bg-zinc-500/10')}>{ex.request.method}</span></span>
              <span className="truncate font-mono text-foreground flex items-center gap-1" title={ex.request.fullUrl}>
                {ex.request.path}
                {ex.notes && <StickyNote className="size-2.5 text-yellow-500 shrink-0" />}
              </span>
              <span className="truncate">{ex.sourceProcess ? <span className="inline-flex items-center px-1 py-0.5 rounded text-[9px] font-bold bg-violet-500/10 text-violet-500">{ex.sourceProcess.name}</span> : <span className="text-muted-foreground font-mono text-[10px]">{ex.request.sourceIp}</span>}</span>
              <span>{ex.response ? <span className={cn('inline-flex items-center px-1 py-0.5 rounded text-[9px] font-bold', STATUS_COLORS[String(ex.response.statusCode)[0]])}>{ex.response.statusCode}</span> : <span className="text-muted-foreground/40 text-[9px]">...</span>}</span>
              <span className="text-muted-foreground font-mono text-[10px]">{ex.response ? `${ex.response.duration}ms` : '-'}</span>
              <span className="text-muted-foreground font-mono text-[10px]">{ex.response?.contentLength ? formatBytes(ex.response.contentLength) : '-'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProcessInfoButton({ pid, machineId }: { pid: number; machineId: string }) {
  const [info, setInfo] = useState<ProcessDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  const handleClick = async () => {
    if (open) { setOpen(false); return; }
    setLoading(true);
    const detail = await ipcClient.getProcessInfo(pid, machineId);
    setInfo(detail);
    setLoading(false);
    setOpen(true);
  };

  return (
    <span className="relative">
      <button
        className={cn('cursor-pointer text-[10px] px-1.5 py-0.5 rounded border transition-colors', open ? 'bg-violet-500/10 border-violet-500/30 text-violet-500' : 'border-border text-muted-foreground hover:text-violet-500 hover:border-violet-500/30')}
        onClick={handleClick}
      >
        {loading ? '...' : 'Inspect'}
      </button>

      {open && info && (
        <div className="absolute left-0 top-7 z-50 w-[380px] rounded-lg border border-border bg-card shadow-lg p-3 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm text-violet-500">{info.name} <span className="text-muted-foreground font-normal">PID {info.pid}</span></span>
            <button className="cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => setOpen(false)}><X className="size-3" /></button>
          </div>

          {/* Command */}
          <div>
            <span className="text-muted-foreground text-[10px] uppercase font-semibold">Command</span>
            <div className="font-mono bg-muted/50 rounded p-1.5 mt-0.5 break-all text-[10px]">{info.cmdline}</div>
          </div>

          {/* Grid info */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            <div><span className="text-muted-foreground">User:</span> <span className="font-mono">{info.user}</span></div>
            <div><span className="text-muted-foreground">CPU:</span> <span className="font-mono">{info.cpuPercent}%</span></div>
            <div><span className="text-muted-foreground">Memory:</span> <span className="font-mono">{info.memoryPercent}%</span></div>
            <div><span className="text-muted-foreground">Threads:</span> <span className="font-mono">{info.threads}</span></div>
            <div><span className="text-muted-foreground">Open FDs:</span> <span className="font-mono">{info.openFiles}</span></div>
            <div><span className="text-muted-foreground">Parent:</span> <span className="font-mono">{info.parentName || info.parentPid}</span></div>
          </div>

          {info.cwd && (
            <div><span className="text-muted-foreground text-[10px] uppercase font-semibold">Working Directory</span><div className="font-mono text-[10px] mt-0.5">{info.cwd}</div></div>
          )}

          <div><span className="text-muted-foreground text-[10px] uppercase font-semibold">Started</span><div className="font-mono text-[10px] mt-0.5">{info.startTime}</div></div>

          {/* Listening ports */}
          {info.ports.length > 0 && (
            <div>
              <span className="text-muted-foreground text-[10px] uppercase font-semibold">Listening Ports</span>
              <div className="flex gap-1.5 mt-0.5 flex-wrap">
                {info.ports.map((p) => (
                  <span key={p.port} className="font-mono bg-green-500/10 text-green-500 px-1.5 py-0.5 rounded text-[10px]">:{p.port}</span>
                ))}
              </div>
            </div>
          )}

          {/* Environment */}
          {Object.keys(info.env).length > 0 && (
            <div>
              <span className="text-muted-foreground text-[10px] uppercase font-semibold">Environment</span>
              <div className="space-y-0.5 mt-0.5">
                {Object.entries(info.env).map(([k, v]) => (
                  <div key={k} className="font-mono text-[10px]"><span className="text-blue-500">{k}</span>=<span className="text-muted-foreground">{v}</span></div>
                ))}
              </div>
            </div>
          )}

          {/* Children */}
          {info.children.length > 0 && (
            <div>
              <span className="text-muted-foreground text-[10px] uppercase font-semibold">Child Processes ({info.children.length})</span>
              <div className="space-y-0.5 mt-0.5">
                {info.children.slice(0, 10).map((c) => (
                  <div key={c.pid} className="font-mono text-[10px]"><span className="text-violet-500">{c.name}</span> <span className="text-muted-foreground">PID {c.pid}</span></div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </span>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h4 className="text-[10px] font-semibold text-muted-foreground uppercase mb-1.5">{title}</h4><div className="bg-muted/30 rounded p-2 border border-border/50">{children}</div></div>;
}

function Headers({ headers, color }: { headers: Record<string, string>; color: string }) {
  return <div className="space-y-0.5">{Object.entries(headers).map(([k, v]) => (<div key={k} className="flex text-xs gap-1"><span className={cn('font-mono font-medium shrink-0', color)}>{k}:</span><span className="font-mono break-all">{v}</span></div>))}</div>;
}

function ErrorLogSection({ exchange }: { exchange: CapturedExchange }) {
  const [logs, setLogs] = useState<ProcessLogResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetched, setFetched] = useState(false);

  // Auto-fetch logs when there's a source process
  useEffect(() => {
    setLogs(null);
    setError(null);
    setFetched(false);
    setLoading(false);
  }, [exchange.id]);

  const fetchLogs = async () => {
    if (!exchange.sourceProcess) return;
    setLoading(true);
    setError(null);
    try {
      const result = await ipcClient.fetchProcessLogs(exchange.sourceProcess.pid, exchange.machineId);
      setLogs(result);
      setFetched(true);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch logs');
      setFetched(true);
    } finally {
      setLoading(false);
    }
  };

  // Auto-fetch on first render if we have process info
  useEffect(() => {
    if (exchange.sourceProcess && !fetched) {
      fetchLogs();
    }
  }, [exchange.id, exchange.sourceProcess]);

  const runtimeLabels: Record<string, string> = {
    systemd: 'Systemd', docker: 'Docker', pm2: 'PM2', plain: 'Process', launchd: 'LaunchDaemon', unknown: 'Unknown',
  };

  return (
    <Section title={`Error Logs (${exchange.response?.statusCode})`}>
      {!exchange.sourceProcess && (
        <p className="text-xs text-muted-foreground">No source process identified. Unable to fetch logs automatically.</p>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
          <Loader2 className="size-3 animate-spin" />
          Fetching process logs...
        </div>
      )}

      {error && (
        <div className="text-xs text-red-400 py-1">{error}</div>
      )}

      {logs && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[10px]">
            <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 font-bold">{runtimeLabels[logs.runtime]}</span>
            <span className="text-muted-foreground font-mono truncate">{logs.source}</span>
            {logs.truncated && <span className="text-yellow-500">Last 100 lines</span>}
          </div>
          <div className="max-h-[200px] overflow-y-auto rounded bg-black/30 border border-border/50">
            <pre className="text-[10px] font-mono leading-relaxed p-2 whitespace-pre-wrap break-all">
              {logs.logs.split('\n').map((line, i) => {
                const isErr = /error|exception|fatal|fail|panic|crash/i.test(line);
                const isWarn = /warn|warning/i.test(line);
                return (
                  <div key={i} className={cn(
                    isErr && 'text-red-400 bg-red-500/10',
                    isWarn && !isErr && 'text-yellow-400 bg-yellow-500/10',
                    !isErr && !isWarn && 'text-muted-foreground',
                  )}>
                    {line}
                  </div>
                );
              })}
            </pre>
          </div>
        </div>
      )}
    </Section>
  );
}

function McpTrafficView({ exchanges, onSelect }: { exchanges: CapturedExchange[]; onSelect: (ex: CapturedExchange) => void }) {
  const mcpExchanges = useMemo(() => {
    return exchanges.filter((ex) => {
      // Check headers for MCP markers
      const reqHeaders = ex.request.headers || {};
      const resHeaders = ex.response?.headers || {};
      if (reqHeaders['mcp-protocol-version'] || reqHeaders['mcp-session-id']) return true;
      if (resHeaders['mcp-protocol-version'] || resHeaders['mcp-session-id']) return true;

      // Check body for JSON-RPC MCP methods
      const body = ex.request.body || '';
      if (body.includes('"jsonrpc"') && (
        body.includes('"tools/') || body.includes('"resources/') || body.includes('"prompts/') ||
        body.includes('"initialize"') || body.includes('"notifications/')
      )) return true;

      return false;
    });
  }, [exchanges]);

  const parseMcpMethod = (ex: CapturedExchange): string => {
    try {
      const body = JSON.parse(ex.request.body || '{}');
      return body.method || 'unknown';
    } catch { return 'unknown'; }
  };

  const METHOD_STYLE: Record<string, string> = {
    'initialize': 'bg-zinc-500/10 text-zinc-400',
    'tools/list': 'bg-blue-500/10 text-blue-500',
    'tools/call': 'bg-blue-500/10 text-blue-500',
    'resources/list': 'bg-green-500/10 text-green-500',
    'resources/read': 'bg-green-500/10 text-green-500',
    'prompts/list': 'bg-purple-500/10 text-purple-500',
    'prompts/get': 'bg-purple-500/10 text-purple-500',
    'notifications/initialized': 'bg-yellow-500/10 text-yellow-500',
  };

  if (mcpExchanges.length === 0) {
    return (
      <div className="text-center py-12 space-y-2">
        <Plug className="size-8 text-muted-foreground/20 mx-auto" />
        <p className="text-sm text-muted-foreground">No MCP traffic detected</p>
        <p className="text-xs text-muted-foreground/60">MCP traffic is detected by headers (mcp-protocol-version, mcp-session-id) or JSON-RPC methods (tools/*, resources/*, prompts/*)</p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="text-xs text-muted-foreground mb-2">{mcpExchanges.length} MCP exchanges detected</div>
      {mcpExchanges.map((ex) => {
        const method = parseMcpMethod(ex);
        const sessionId = ex.request.headers['mcp-session-id'] || ex.response?.headers['mcp-session-id'] || '';
        return (
          <div key={ex.id} className="flex items-center gap-2 px-3 py-2 rounded-md hover:bg-accent/50 cursor-pointer text-xs" onClick={() => onSelect(ex)}>
            <span className="text-muted-foreground font-mono w-16 shrink-0">{new Date(ex.timestamp).toLocaleTimeString()}</span>
            <span className={cn('shrink-0 px-2 py-0.5 rounded font-mono font-bold text-[10px]', METHOD_STYLE[method] || 'bg-muted text-muted-foreground')}>{method}</span>
            <span className="font-mono truncate flex-1 text-muted-foreground">{ex.request.path}</span>
            {sessionId && <span className="text-[9px] text-muted-foreground/50 font-mono truncate max-w-[100px]" title={sessionId}>{sessionId.substring(0, 8)}...</span>}
            {ex.response && <span className={cn('font-mono font-bold text-[10px]', ex.response.statusCode >= 400 ? 'text-red-500' : 'text-green-500')}>{ex.response.statusCode}</span>}
            {ex.response && <span className="text-muted-foreground font-mono w-14 text-right">{ex.response.duration}ms</span>}
          </div>
        );
      })}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}
