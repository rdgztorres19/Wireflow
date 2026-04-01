import { useEffect, useState } from 'react';
import { History, Trash2, Download, Server, FlaskConical, FileCode, BarChart3, BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ipcClient } from '@/lib/ipc-client';
import { useCaptureStore } from '@/hooks/use-capture-store';
import { generatePostmanCollection } from '@/lib/test-generator';
import { generateMockServer } from '@/lib/mock-generator';
import { generateMarkdownDocs, generateOpenApiYaml } from '@/lib/docs-generator';
import type { CaptureSession, CapturedExchange } from '../../../shared/types';
import { toast } from 'sonner';

export default function SessionsPage() {
  const [sessions, setSessions] = useState<CaptureSession[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareData, setCompareData] = useState<{ a: CapturedExchange[]; b: CapturedExchange[] } | null>(null);
  const liveExchanges = useCaptureStore((s) => s.exchanges);

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    setSessions(await ipcClient.listSessions());
  };

  const handleDelete = async (id: string) => {
    await ipcClient.deleteSession(id);
    toast.success('Session deleted');
    await loadSessions();
  };

  const handleExport = async (id: string, format: 'json' | 'har' | 'csv') => {
    const data = await ipcClient.exportSession(id, format);
    downloadFile(`session-${id}.${format}`, data);
    toast.success(`Exported as ${format.toUpperCase()}`);
  };

  const handleExportPostman = async (id: string) => {
    const exchanges = await ipcClient.loadSession(id);
    const collection = generatePostmanCollection(exchanges);
    downloadFile(`postman-collection-${id}.json`, collection);
    toast.success('Postman collection exported');
  };

  const handleGenerateMock = async (id: string) => {
    const exchanges = await ipcClient.loadSession(id);
    const { packageJson, serverJs } = generateMockServer(exchanges);
    downloadFile(`mock-server-package.json`, packageJson);
    downloadFile(`mock-server.js`, serverJs);
    toast.success('Mock server files generated (package.json + server.js)');
  };

  const handleGenerateDocs = async (id: string, format: 'markdown' | 'openapi') => {
    const exchanges = await ipcClient.loadSession(id);
    if (format === 'markdown') {
      downloadFile(`api-docs-${id}.md`, generateMarkdownDocs(exchanges));
      toast.success('Markdown API docs generated');
    } else {
      downloadFile(`openapi-${id}.yaml`, generateOpenApiYaml(exchanges));
      toast.success('OpenAPI YAML generated');
    }
  };

  const handleCompareWithLive = async (id: string) => {
    const sessionExchanges = await ipcClient.loadSession(id);
    setCompareData({ a: sessionExchanges, b: liveExchanges });
  };

  const handleCompare = async () => {
    if (compareIds.length !== 2) return;
    const a = await ipcClient.loadSession(compareIds[0]);
    const b = await ipcClient.loadSession(compareIds[1]);
    setCompareData({ a, b });
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => prev.includes(id) ? prev.filter((i) => i !== id) : [...prev.slice(-1), id]);
  };

  return (
    <div className="container-fluid space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Sessions</h1>
          <p className="text-sm text-muted-foreground mt-1">Saved capture sessions</p>
        </div>
        <div className="flex items-center gap-2">
          {compareIds.length === 2 && (
            <button className="cursor-pointer inline-flex items-center gap-2 h-8.5 px-3 rounded-md text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs" onClick={handleCompare}>
              <BarChart3 className="size-3.5" />Compare Sessions
            </button>
          )}
        </div>
      </div>

      {/* Compare view */}
      {compareData && (
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between px-5 min-h-14 border-b border-border">
            <h3 className="text-base font-semibold">Performance Comparison</h3>
            <button className="cursor-pointer text-sm text-muted-foreground hover:text-foreground" onClick={() => setCompareData(null)}>Close</button>
          </div>
          <div className="p-5">
            <SessionCompare a={compareData.a} b={compareData.b} />
          </div>
        </div>
      )}

      <div className="space-y-3">
        {sessions.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-12 shadow-xs text-center">
            <History className="size-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">No saved sessions</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Sessions are saved from the Capture page</p>
          </div>
        )}

        {sessions.map((session) => (
          <div key={session.id} className="rounded-xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <input type="checkbox" className="size-4 accent-blue-500" checked={compareIds.includes(session.id)} onChange={() => toggleCompare(session.id)} />
                <div>
                  <div className="font-semibold text-sm">{session.name}</div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                    <span>{new Date(session.startTime).toLocaleString()}</span>
                    <span>{session.exchangeCount} requests</span>
                    <span>{session.machineName}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button className="cursor-pointer inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] text-muted-foreground border border-border/50 hover:bg-accent hover:text-foreground" onClick={() => handleExport(session.id, 'json')}><Download className="size-3" />JSON</button>
                <button className="cursor-pointer inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] text-muted-foreground border border-border/50 hover:bg-accent hover:text-foreground" onClick={() => handleExport(session.id, 'har')}><FileCode className="size-3" />HAR</button>
                <button className="cursor-pointer inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] text-muted-foreground border border-border/50 hover:bg-accent hover:text-foreground" onClick={() => handleExportPostman(session.id)}><FlaskConical className="size-3" />Postman</button>
                <button className="cursor-pointer inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] text-muted-foreground border border-border/50 hover:bg-accent hover:text-foreground" onClick={() => handleGenerateMock(session.id)}><Server className="size-3" />Mock Server</button>
                <button className="cursor-pointer inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] text-muted-foreground border border-border/50 hover:bg-accent hover:text-foreground" onClick={() => handleGenerateDocs(session.id, 'markdown')}><BookOpen className="size-3" />API Docs</button>
                {liveExchanges.length > 0 && (
                  <button className="cursor-pointer inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] text-muted-foreground border border-border/50 hover:bg-accent hover:text-foreground" onClick={() => handleCompareWithLive(session.id)}><BarChart3 className="size-3" />Compare</button>
                )}
                <button className="cursor-pointer inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] text-muted-foreground border border-red-500/20 hover:bg-destructive/10 hover:text-destructive" onClick={() => handleDelete(session.id)}><Trash2 className="size-3" />Delete</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SessionCompare({ a, b }: { a: CapturedExchange[]; b: CapturedExchange[] }) {
  // Group by endpoint and compare metrics
  const getStats = (exchanges: CapturedExchange[]) => {
    const map = new Map<string, number[]>();
    for (const ex of exchanges) {
      if (!ex.response) continue;
      const key = `${ex.request.method} ${ex.request.path}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(ex.response.duration);
    }
    const result: Record<string, { avg: number; count: number; errorRate: number }> = {};
    for (const [key, durations] of map) {
      const errors = exchanges.filter((e) => e.response && e.response.statusCode >= 400 && `${e.request.method} ${e.request.path}` === key);
      result[key] = {
        avg: Math.round(durations.reduce((s, d) => s + d, 0) / durations.length),
        count: durations.length,
        errorRate: Math.round((errors.length / durations.length) * 100),
      };
    }
    return result;
  };

  const statsA = getStats(a);
  const statsB = getStats(b);
  const allEndpoints = [...new Set([...Object.keys(statsA), ...Object.keys(statsB)])].sort();

  let improved = 0, regressed = 0, stable = 0;
  for (const ep of allEndpoints) {
    if (statsA[ep] && statsB[ep]) {
      const diff = ((statsB[ep].avg - statsA[ep].avg) / statsA[ep].avg) * 100;
      if (diff > 20) regressed++;
      else if (diff < -20) improved++;
      else stable++;
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-4 text-sm">
        <span className="text-green-500 font-medium">{improved} improved</span>
        <span className="text-red-500 font-medium">{regressed} regressed</span>
        <span className="text-muted-foreground">{stable} stable</span>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border text-muted-foreground uppercase">
            <th className="text-left py-2 px-3 font-medium">Endpoint</th>
            <th className="text-right py-2 px-3 font-medium">Session A</th>
            <th className="text-right py-2 px-3 font-medium">Session B / Live</th>
            <th className="text-right py-2 px-3 font-medium">Change</th>
          </tr>
        </thead>
        <tbody>
          {allEndpoints.map((ep) => {
            const sa = statsA[ep];
            const sb = statsB[ep];
            const diff = sa && sb ? ((sb.avg - sa.avg) / sa.avg) * 100 : 0;
            return (
              <tr key={ep} className="border-b border-border/50">
                <td className="py-2 px-3 font-mono">{ep}</td>
                <td className="py-2 px-3 font-mono text-right">{sa ? `${sa.avg}ms (${sa.count})` : '-'}</td>
                <td className="py-2 px-3 font-mono text-right">{sb ? `${sb.avg}ms (${sb.count})` : '-'}</td>
                <td className={cn('py-2 px-3 font-mono text-right font-bold', diff > 20 ? 'text-red-500' : diff < -20 ? 'text-green-500' : 'text-muted-foreground')}>
                  {sa && sb ? `${diff > 0 ? '+' : ''}${Math.round(diff)}%` : 'new'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function downloadFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
