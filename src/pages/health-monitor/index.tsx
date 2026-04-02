import { useEffect, useState, useCallback } from 'react';
import { Heart, Plus, Trash2, RefreshCw, Play, Square, Settings2, ArrowUpCircle, ArrowDownCircle, MinusCircle, X, Loader2, ExternalLink } from 'lucide-react';
import { AreaChart, Area, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, BarChart, Bar, Cell } from 'recharts';
import { cn } from '@/lib/utils';
import { ipcClient } from '@/lib/ipc-client';
import type { HealthCheckTarget, HealthCheckResult, HealthCheckSummary } from '../../../shared/types';

const STATUS_COLORS = { up: '#22c55e', down: '#ef4444', degraded: '#eab308', unknown: '#71717a' };
const STATUS_BG = { up: 'bg-green-500', down: 'bg-red-500', degraded: 'bg-yellow-500', unknown: 'bg-zinc-500' };
const STATUS_TEXT = { up: 'text-green-500', down: 'text-red-500', degraded: 'text-yellow-500', unknown: 'text-zinc-400' };

export default function HealthMonitorPage() {
  const [summaries, setSummaries] = useState<HealthCheckSummary[]>([]);
  const [settings, setSettings] = useState({ intervalSec: 30, enabled: false });
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    const [sums, sett] = await Promise.all([
      ipcClient.getHealthSummaries(),
      ipcClient.getHealthSettings(),
    ]);
    setSummaries(sums);
    setSettings(sett);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    ipcClient.onHealthResult(() => loadData());
    const poll = setInterval(loadData, 10000);
    return () => {
      clearInterval(poll);
      ipcClient.removeHealthListeners();
    };
  }, [loadData]);

  const toggleMonitor = async () => {
    const newSettings = { ...settings, enabled: !settings.enabled };
    await ipcClient.saveHealthSettings(newSettings);
    setSettings(newSettings);
  };

  const deleteTarget = async (id: string) => {
    await ipcClient.deleteHealthTarget(id);
    if (selectedTarget === id) setSelectedTarget(null);
    loadData();
  };

  const checkNow = async (targetId: string) => {
    await ipcClient.checkHealthNow(targetId);
    loadData();
  };

  const selectedSummary = summaries.find((s) => s.target.id === selectedTarget);

  return (
    <div className="container-fluid space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Health Monitor</h1>
          <p className="text-sm text-muted-foreground mt-1">Track API uptime and response times</p>
        </div>
        <div className="flex items-center gap-2">
          <IntervalSelector settings={settings} onChange={async (s) => { await ipcClient.saveHealthSettings(s); setSettings(s); }} />
          <button
            onClick={toggleMonitor}
            className={cn('flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer',
              settings.enabled ? 'bg-red-500/10 text-red-500 hover:bg-red-500/20' : 'bg-green-500/10 text-green-500 hover:bg-green-500/20')}
          >
            {settings.enabled ? <><Square className="size-4" /> Stop</> : <><Play className="size-4" /> Start</>}
          </button>
          <button onClick={() => setShowAddForm(true)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors cursor-pointer">
            <Plus className="size-4" /> Add Target
          </button>
        </div>
      </div>

      {/* Status indicator */}
      {settings.enabled && (
        <div className="flex items-center gap-2 text-xs text-green-500">
          <span className="size-2 rounded-full bg-green-500 animate-pulse" />
          Monitoring every {settings.intervalSec}s
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : summaries.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Heart className="size-12 text-muted-foreground/20 mb-4" />
          <h3 className="text-lg font-medium mb-1">No health targets configured</h3>
          <p className="text-sm text-muted-foreground mb-4">Add API endpoints to monitor their availability and response times</p>
          <button onClick={() => setShowAddForm(true)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 cursor-pointer">
            <Plus className="size-4" /> Add Target
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_400px] gap-6">
          {/* Left: Target cards */}
          <div className="space-y-4">
            {/* Overview stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <MiniStat label="Total Targets" value={String(summaries.length)} color="text-blue-500" />
              <MiniStat label="Up" value={String(summaries.filter((s) => s.currentStatus === 'up').length)} color="text-green-500" />
              <MiniStat label="Down" value={String(summaries.filter((s) => s.currentStatus === 'down').length)} color="text-red-500" />
              <MiniStat label="Degraded" value={String(summaries.filter((s) => s.currentStatus === 'degraded').length)} color="text-yellow-500" />
            </div>

            {/* Target cards */}
            {summaries.map((summary) => (
              <TargetCard
                key={summary.target.id}
                summary={summary}
                selected={selectedTarget === summary.target.id}
                onSelect={() => setSelectedTarget(summary.target.id)}
                onDelete={() => deleteTarget(summary.target.id)}
                onCheckNow={() => checkNow(summary.target.id)}
              />
            ))}
          </div>

          {/* Right: Detail panel */}
          {selectedSummary && (
            <TargetDetailPanel summary={selectedSummary} onClose={() => setSelectedTarget(null)} />
          )}
        </div>
      )}

      {/* Add Target Form */}
      {showAddForm && <AddTargetForm onClose={() => setShowAddForm(false)} onSaved={() => { setShowAddForm(false); loadData(); }} />}
    </div>
  );
}

// ─── Target Card ─────────────────────────────────────────────
function TargetCard({ summary, selected, onSelect, onDelete, onCheckNow }: {
  summary: HealthCheckSummary;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onCheckNow: () => void;
}) {
  const { target, currentStatus, uptimePercent, avgResponseTime, history } = summary;

  // Build uptime bar data (last 60 checks)
  const recentHistory = history.slice(-60);

  // Build response time sparkline
  const sparkData = history.slice(-30).map((r) => ({
    time: new Date(r.timestamp).toLocaleTimeString(),
    ms: r.responseTimeMs || 0,
    status: r.status,
  }));

  return (
    <div
      className={cn('rounded-xl border bg-card shadow-xs transition-all cursor-pointer hover:border-primary/30',
        selected ? 'border-primary ring-1 ring-primary/20' : 'border-border')}
      onClick={onSelect}
    >
      <div className="p-4">
        {/* Top row */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-3">
            <StatusIcon status={currentStatus} />
            <div>
              <h3 className="font-semibold text-sm">{target.name}</h3>
              <p className="text-xs text-muted-foreground font-mono">{target.url}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={(e) => { e.stopPropagation(); onCheckNow(); }} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer" title="Check now">
              <RefreshCw className="size-3.5" />
            </button>
            <button onClick={(e) => { e.stopPropagation(); onDelete(); }} className="p-1.5 rounded-md hover:bg-red-500/10 text-muted-foreground hover:text-red-500 transition-colors cursor-pointer" title="Delete">
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4 mb-3">
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Uptime</div>
            <div className={cn('text-lg font-bold', uptimePercent >= 99 ? 'text-green-500' : uptimePercent >= 95 ? 'text-yellow-500' : 'text-red-500')}>
              {uptimePercent}%
            </div>
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Avg Response</div>
            <div className="text-lg font-bold">{avgResponseTime}ms</div>
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Checks</div>
            <div className="text-lg font-bold">{history.length}</div>
          </div>
        </div>

        {/* Uptime bar (GitHub-style) */}
        <div className="flex gap-[2px] h-6 items-end">
          {recentHistory.map((r, i) => (
            <div
              key={i}
              className={cn('flex-1 rounded-[1px] min-w-[3px] transition-colors', STATUS_BG[r.status])}
              style={{ height: r.status === 'up' ? '100%' : r.status === 'degraded' ? '60%' : '30%', opacity: r.status === 'up' ? 0.7 : 1 }}
              title={`${new Date(r.timestamp).toLocaleString()} — ${r.status}${r.responseTimeMs ? ` (${r.responseTimeMs}ms)` : ''}${r.error ? ` — ${r.error}` : ''}`}
            />
          ))}
          {recentHistory.length === 0 && (
            <div className="flex-1 h-full rounded-sm bg-muted/30 flex items-center justify-center text-[9px] text-muted-foreground">
              No data yet
            </div>
          )}
        </div>

        {/* Response time sparkline */}
        {sparkData.length > 2 && (
          <div className="mt-3 h-[40px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparkData}>
                <defs>
                  <linearGradient id={`grad-${target.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="ms" stroke="#3b82f6" strokeWidth={1.5} fill={`url(#grad-${target.id})`} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Detail Panel ────────────────────────────────────────────
function TargetDetailPanel({ summary, onClose }: { summary: HealthCheckSummary; onClose: () => void }) {
  const { target, currentStatus, uptimePercent, avgResponseTime, history, lastCheck } = summary;

  // Response time chart data
  const chartData = history.slice(-100).map((r) => ({
    time: new Date(r.timestamp).toLocaleTimeString(),
    ms: r.responseTimeMs || 0,
    status: r.status,
  }));

  // Calculate downtime incidents
  const incidents: Array<{ start: string; end?: string; duration: string; error?: string }> = [];
  let currentIncident: { start: string; error?: string } | null = null;

  for (const r of history) {
    if (r.status === 'down') {
      if (!currentIncident) currentIncident = { start: r.timestamp, error: r.error };
    } else {
      if (currentIncident) {
        const dur = new Date(r.timestamp).getTime() - new Date(currentIncident.start).getTime();
        incidents.push({
          start: currentIncident.start,
          end: r.timestamp,
          duration: formatDuration(dur),
          error: currentIncident.error,
        });
        currentIncident = null;
      }
    }
  }
  if (currentIncident) {
    const dur = Date.now() - new Date(currentIncident.start).getTime();
    incidents.push({ start: currentIncident.start, duration: formatDuration(dur), error: currentIncident.error });
  }

  // Status distribution for pie-like bar
  const statusCounts = { up: 0, down: 0, degraded: 0 };
  for (const r of history) {
    if (r.status in statusCounts) statusCounts[r.status as keyof typeof statusCounts]++;
  }
  const total = history.length || 1;

  return (
    <div className="rounded-xl border border-border bg-card shadow-xs h-fit sticky top-4">
      <div className="flex items-center gap-2 px-4 min-h-12 border-b border-border">
        <StatusIcon status={currentStatus} size="sm" />
        <h3 className="text-sm font-semibold flex-1 truncate">{target.name}</h3>
        <button onClick={onClose} className="p-1 rounded-md hover:bg-muted text-muted-foreground transition-colors cursor-pointer">
          <X className="size-4" />
        </button>
      </div>

      <div className="p-4 space-y-4 max-h-[calc(100vh-200px)] overflow-y-auto">
        {/* URL */}
        <div className="text-xs font-mono text-muted-foreground break-all">{target.url}</div>

        {/* Status distribution bar */}
        <div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">Status Distribution</div>
          <div className="flex h-3 rounded-full overflow-hidden bg-muted/30">
            {statusCounts.up > 0 && <div className="bg-green-500 transition-all" style={{ width: `${(statusCounts.up / total) * 100}%` }} />}
            {statusCounts.degraded > 0 && <div className="bg-yellow-500 transition-all" style={{ width: `${(statusCounts.degraded / total) * 100}%` }} />}
            {statusCounts.down > 0 && <div className="bg-red-500 transition-all" style={{ width: `${(statusCounts.down / total) * 100}%` }} />}
          </div>
          <div className="flex gap-3 mt-1.5 text-[10px]">
            <span className="text-green-500">{statusCounts.up} up</span>
            <span className="text-yellow-500">{statusCounts.degraded} degraded</span>
            <span className="text-red-500">{statusCounts.down} down</span>
          </div>
        </div>

        {/* Response time chart */}
        {chartData.length > 2 && (
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">Response Time (ms)</div>
            <div className="h-[140px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="time" tick={{ fontSize: 9 }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 9 }} width={35} />
                  <Tooltip
                    contentStyle={{ background: 'var(--background)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 11 }}
                    formatter={(value: number) => [`${value}ms`, 'Response Time']}
                  />
                  <Line type="monotone" dataKey="ms" stroke="#3b82f6" strokeWidth={1.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Last check */}
        {lastCheck && (
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">Last Check</div>
            <div className="rounded-lg bg-muted/30 p-2.5 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Time</span>
                <span>{new Date(lastCheck.timestamp).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status</span>
                <span className={STATUS_TEXT[lastCheck.status]}>{lastCheck.status}</span>
              </div>
              {lastCheck.statusCode && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">HTTP</span>
                  <span>{lastCheck.statusCode}</span>
                </div>
              )}
              {lastCheck.responseTimeMs !== undefined && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Response</span>
                  <span>{lastCheck.responseTimeMs}ms</span>
                </div>
              )}
              {lastCheck.error && (
                <div className="text-red-400 text-[10px] mt-1">{lastCheck.error}</div>
              )}
            </div>
          </div>
        )}

        {/* Downtime incidents */}
        {incidents.length > 0 && (
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">
              Downtime Incidents ({incidents.length})
            </div>
            <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
              {incidents.reverse().slice(0, 20).map((inc, i) => (
                <div key={i} className="rounded-lg bg-red-500/5 border border-red-500/10 p-2 text-xs">
                  <div className="flex justify-between mb-0.5">
                    <span className="text-red-400 font-medium">Down for {inc.duration}</span>
                    <span className="text-muted-foreground">{new Date(inc.start).toLocaleString()}</span>
                  </div>
                  {inc.error && <div className="text-[10px] text-muted-foreground">{inc.error}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Config */}
        <div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">Configuration</div>
          <div className="rounded-lg bg-muted/30 p-2.5 text-xs space-y-1">
            <div className="flex justify-between"><span className="text-muted-foreground">Method</span><span>{target.method}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Timeout</span><span>{target.timeoutMs}ms</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Expected Status</span><span>{target.expectedStatus || 200}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Add Target Form ─────────────────────────────────────────
function AddTargetForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [method, setMethod] = useState<'GET' | 'HEAD'>('GET');
  const [expectedStatus, setExpectedStatus] = useState(200);
  const [timeoutMs, setTimeoutMs] = useState(5000);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!name.trim() || !url.trim()) return;
    setSaving(true);
    const target: HealthCheckTarget = {
      id: `ht-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      name: name.trim(),
      url: url.trim(),
      method,
      expectedStatus,
      timeoutMs,
      enabled: true,
    };
    await ipcClient.addHealthTarget(target);
    setSaving(false);
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center px-5 min-h-14 border-b border-border">
          <h3 className="text-base font-semibold flex-1">Add Health Target</h3>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground transition-colors cursor-pointer"><X className="size-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My API" className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">URL</label>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:8080/health" className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Method</label>
              <select value={method} onChange={(e) => setMethod(e.target.value as 'GET' | 'HEAD')} className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm">
                <option value="GET">GET</option>
                <option value="HEAD">HEAD</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Expected Status</label>
              <input type="number" value={expectedStatus} onChange={(e) => setExpectedStatus(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Timeout (ms)</label>
              <input type="number" value={timeoutMs} onChange={(e) => setTimeoutMs(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="px-4 py-2 rounded-lg border border-input text-sm hover:bg-muted transition-colors cursor-pointer">Cancel</button>
            <button onClick={handleSave} disabled={saving || !name.trim() || !url.trim()} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer">
              {saving ? 'Saving...' : 'Add Target'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────
function StatusIcon({ status, size = 'md' }: { status: string; size?: 'sm' | 'md' }) {
  const s = size === 'sm' ? 'size-4' : 'size-5';
  switch (status) {
    case 'up': return <ArrowUpCircle className={cn(s, 'text-green-500')} />;
    case 'down': return <ArrowDownCircle className={cn(s, 'text-red-500')} />;
    case 'degraded': return <MinusCircle className={cn(s, 'text-yellow-500')} />;
    default: return <MinusCircle className={cn(s, 'text-zinc-400')} />;
  }
}

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</div>
      <div className={cn('text-xl font-bold', color)}>{value}</div>
    </div>
  );
}

function IntervalSelector({ settings, onChange }: { settings: { intervalSec: number; enabled: boolean }; onChange: (s: { intervalSec: number; enabled: boolean }) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <Settings2 className="size-4 text-muted-foreground" />
      <select
        value={settings.intervalSec}
        onChange={(e) => onChange({ ...settings, intervalSec: Number(e.target.value) })}
        className="px-2 py-1.5 rounded-lg border border-input bg-background text-xs"
      >
        <option value="10">10s</option>
        <option value="15">15s</option>
        <option value="30">30s</option>
        <option value="60">1m</option>
        <option value="120">2m</option>
        <option value="300">5m</option>
        <option value="600">10m</option>
      </select>
    </div>
  );
}

function formatDuration(ms: number): string {
  if (ms < 60000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3600000) return `${Math.round(ms / 60000)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}
