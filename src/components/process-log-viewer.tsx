import { useState } from 'react';
import { FileText, Loader2, X, Terminal, Tag, AlertCircle } from 'lucide-react';
import { ipcClient } from '@/lib/ipc-client';
import { cn } from '@/lib/utils';
import type { ProcessLogResult } from '../../shared/types';

interface ProcessLogViewerProps {
  pid: number;
  machineId: string;
  processName?: string;
}

export function ProcessLogViewerButton({ pid, machineId, processName }: ProcessLogViewerProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ProcessLogResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const logs = await ipcClient.fetchProcessLogs(pid, machineId);
      setResult(logs);
      setOpen(true);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch logs');
    } finally {
      setLoading(false);
    }
  };

  const runtimeLabel: Record<string, string> = {
    systemd: 'Systemd Service',
    docker: 'Docker Container',
    pm2: 'PM2 Process',
    plain: 'Plain Process',
    launchd: 'macOS LaunchDaemon',
    unknown: 'Unknown',
  };

  const runtimeColor: Record<string, string> = {
    systemd: 'text-green-500 bg-green-500/10',
    docker: 'text-blue-500 bg-blue-500/10',
    pm2: 'text-purple-500 bg-purple-500/10',
    plain: 'text-zinc-500 bg-zinc-500/10',
    launchd: 'text-orange-500 bg-orange-500/10',
    unknown: 'text-zinc-400 bg-zinc-400/10',
  };

  return (
    <>
      <button
        onClick={fetchLogs}
        disabled={loading}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 transition-colors cursor-pointer disabled:opacity-50"
        title="Fetch process logs"
      >
        {loading ? <Loader2 className="size-3 animate-spin" /> : <FileText className="size-3" />}
        Logs
      </button>

      {error && !open && (
        <span className="text-[10px] text-red-500 ml-1">{error}</span>
      )}

      {open && result && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="w-[85vw] max-w-5xl h-[75vh] rounded-xl border border-border bg-card shadow-xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center gap-3 px-5 min-h-14 border-b border-border shrink-0">
              <Terminal className="size-4 text-amber-500" />
              <div className="flex-1">
                <h3 className="text-sm font-semibold">
                  Process Logs — {processName || `PID ${pid}`}
                </h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className={cn('inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold', runtimeColor[result.runtime])}>
                    <Tag className="size-2.5" />
                    {runtimeLabel[result.runtime]}
                  </span>
                  <span className="text-[10px] text-muted-foreground font-mono">{result.source}</span>
                  {result.truncated && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-yellow-500">
                      <AlertCircle className="size-2.5" /> Truncated to last 100 lines
                    </span>
                  )}
                </div>
              </div>
              <button onClick={() => setOpen(false)} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                <X className="size-5" />
              </button>
            </div>

            {/* Log Content */}
            <div className="flex-1 overflow-auto p-1">
              <pre className="text-xs font-mono leading-relaxed p-3 whitespace-pre-wrap break-all text-muted-foreground">
                {result.logs.split('\n').map((line, i) => {
                  const isError = /error|exception|fatal|fail|panic|crash/i.test(line);
                  const isWarn = /warn|warning|deprecated/i.test(line);
                  return (
                    <div key={i} className={cn(
                      'px-1 rounded-sm',
                      isError && 'bg-red-500/10 text-red-400',
                      isWarn && !isError && 'bg-yellow-500/10 text-yellow-400',
                    )}>
                      <span className="inline-block w-8 text-right mr-3 text-muted-foreground/40 select-none">{i + 1}</span>
                      {line}
                    </div>
                  );
                })}
              </pre>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-5 py-2 border-t border-border text-xs text-muted-foreground">
              <span>{result.logs.split('\n').length} lines</span>
              <button
                onClick={() => { navigator.clipboard.writeText(result.logs); }}
                className="px-3 py-1 rounded-md hover:bg-muted transition-colors cursor-pointer"
              >
                Copy to clipboard
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
