import { useMemo, useState } from 'react';
import { Link2, ChevronRight, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CapturedExchange } from '../../shared/types';

const CORRELATION_HEADERS = [
  'x-request-id', 'x-correlation-id', 'x-trace-id', 'traceparent',
  'x-amzn-trace-id', 'x-b3-traceid', 'request-id', 'x-req-id',
];

interface Transaction {
  correlationId: string;
  headerName: string;
  exchanges: CapturedExchange[];
  totalDuration: number;
  hasErrors: boolean;
}

function findCorrelationId(ex: CapturedExchange): { id: string; header: string } | null {
  // Check request headers
  for (const h of CORRELATION_HEADERS) {
    const val = ex.request.headers[h];
    if (val) return { id: val, header: h };
  }
  // Check response headers
  if (ex.response) {
    for (const h of CORRELATION_HEADERS) {
      const val = ex.response.headers[h];
      if (val) return { id: val, header: h };
    }
  }
  return null;
}

const METHOD_COLORS: Record<string, string> = {
  GET: 'text-green-500', POST: 'text-blue-500', PUT: 'text-orange-500', DELETE: 'text-red-500', PATCH: 'text-purple-500',
};

export function CorrelationTracker({ exchanges, onSelect }: { exchanges: CapturedExchange[]; onSelect: (ex: CapturedExchange) => void }) {
  const transactions = useMemo(() => {
    const groups = new Map<string, { header: string; exchanges: CapturedExchange[] }>();

    for (const ex of exchanges) {
      const corr = findCorrelationId(ex);
      if (!corr) continue;
      if (!groups.has(corr.id)) groups.set(corr.id, { header: corr.header, exchanges: [] });
      groups.get(corr.id)!.exchanges.push(ex);
    }

    const result: Transaction[] = [];
    for (const [id, { header, exchanges: exs }] of groups) {
      if (exs.length < 2) continue; // Only show transactions with multiple requests
      const sorted = exs.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      const first = new Date(sorted[0].timestamp).getTime();
      const last = sorted[sorted.length - 1].response
        ? new Date(sorted[sorted.length - 1].timestamp).getTime() + (sorted[sorted.length - 1].response?.duration || 0)
        : new Date(sorted[sorted.length - 1].timestamp).getTime();

      result.push({
        correlationId: id,
        headerName: header,
        exchanges: sorted,
        totalDuration: last - first,
        hasErrors: sorted.some((e) => e.response && e.response.statusCode >= 400),
      });
    }

    return result.sort((a, b) => new Date(b.exchanges[0].timestamp).getTime() - new Date(a.exchanges[0].timestamp).getTime());
  }, [exchanges]);

  if (transactions.length === 0) {
    return (
      <div className="text-center py-12 space-y-2">
        <Link2 className="size-8 text-muted-foreground/20 mx-auto" />
        <p className="text-sm text-muted-foreground">No correlated transactions found</p>
        <p className="text-xs text-muted-foreground/60">Transactions appear when requests share headers like X-Request-ID, X-Correlation-ID, or traceparent</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {transactions.map((tx) => (
        <TransactionCard key={tx.correlationId} transaction={tx} onSelect={onSelect} />
      ))}
    </div>
  );
}

function TransactionCard({ transaction, onSelect }: { transaction: Transaction; onSelect: (ex: CapturedExchange) => void }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={cn('rounded-lg border p-3', transaction.hasErrors ? 'border-red-500/30 bg-red-500/5' : 'border-border')}>
      <button className="cursor-pointer w-full flex items-center gap-2 text-left" onClick={() => setExpanded(!expanded)}>
        {expanded ? <ChevronDown className="size-3.5 text-muted-foreground shrink-0" /> : <ChevronRight className="size-3.5 text-muted-foreground shrink-0" />}
        <Link2 className="size-3.5 text-blue-500 shrink-0" />
        <span className="font-mono text-xs truncate flex-1" title={transaction.correlationId}>{transaction.correlationId}</span>
        <span className="text-[10px] text-muted-foreground shrink-0">{transaction.headerName}</span>
        <span className="text-[10px] font-mono text-muted-foreground shrink-0">{transaction.exchanges.length} reqs</span>
        <span className="text-[10px] font-mono text-muted-foreground shrink-0">{transaction.totalDuration}ms total</span>
      </button>

      {expanded && (
        <div className="mt-2 ml-5 space-y-0.5">
          {/* Timeline bar */}
          <div className="h-6 relative bg-muted/30 rounded-sm mb-2 overflow-hidden">
            {transaction.exchanges.map((ex, i) => {
              const start = new Date(ex.timestamp).getTime() - new Date(transaction.exchanges[0].timestamp).getTime();
              const duration = ex.response?.duration || 50;
              const totalSpan = transaction.totalDuration || 1;
              const left = (start / totalSpan) * 100;
              const width = Math.max((duration / totalSpan) * 100, 2);
              const isError = ex.response && ex.response.statusCode >= 400;

              return (
                <div
                  key={ex.id}
                  className={cn('absolute top-1 h-4 rounded-sm cursor-pointer opacity-80 hover:opacity-100', isError ? 'bg-red-500' : 'bg-blue-500')}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  onClick={() => onSelect(ex)}
                  title={`${ex.request.method} ${ex.request.path} - ${ex.response?.statusCode || 'pending'} (${duration}ms)`}
                />
              );
            })}
          </div>

          {/* Request list */}
          {transaction.exchanges.map((ex) => (
            <div key={ex.id} className="flex items-center gap-2 py-1 px-2 rounded hover:bg-accent/50 cursor-pointer text-xs" onClick={() => onSelect(ex)}>
              <span className={cn('font-bold font-mono w-12', METHOD_COLORS[ex.request.method])}>{ex.request.method}</span>
              <span className="font-mono truncate flex-1">{ex.request.path}</span>
              {ex.sourceProcess && <span className="text-violet-500 text-[10px]">{ex.sourceProcess.name}</span>}
              {ex.response && <span className={cn('font-mono font-bold', ex.response.statusCode >= 400 ? 'text-red-500' : 'text-green-500')}>{ex.response.statusCode}</span>}
              <span className="font-mono text-muted-foreground">{ex.response?.duration || '-'}ms</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
