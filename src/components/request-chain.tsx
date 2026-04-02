import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { CapturedExchange } from '../../shared/types';

const METHOD_COLORS: Record<string, string> = {
  GET: 'text-green-500', POST: 'text-blue-500', PUT: 'text-orange-500', DELETE: 'text-red-500', PATCH: 'text-purple-500',
};

interface ChainNode {
  exchange: CapturedExchange;
  children: ChainNode[];
  totalDuration: number;
}

/**
 * Detect request chains: when a process receives a request and then makes outgoing requests
 * within a short time window, they are likely part of the same chain.
 */
export function detectChains(exchanges: CapturedExchange[]): ChainNode[] {
  if (exchanges.length === 0) return [];

  // Limit to last 500 exchanges to prevent performance issues
  const recent = exchanges.length > 500 ? exchanges.slice(-500) : exchanges;
  const sorted = [...recent].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  const used = new Set<string>();
  const chains: ChainNode[] = [];
  const CHAIN_WINDOW_MS = 200; // requests within 200ms are part of the same chain

  for (const ex of sorted) {
    if (used.has(ex.id)) continue;
    if (chains.length >= 100) break; // Limit total chains

    // Find children: requests that happened right after this one,
    // where the source process matches the destination of the parent
    const children = findChildren(ex, sorted, used, CHAIN_WINDOW_MS);
    if (children.length > 0) {
      used.add(ex.id);
      const node: ChainNode = {
        exchange: ex,
        children,
        totalDuration: calculateTotalDuration(ex, children),
      };
      chains.push(node);
    }
  }

  return chains;
}

function findChildren(parent: CapturedExchange, all: CapturedExchange[], used: Set<string>, windowMs: number, depth = 0): ChainNode[] {
  if (depth > 5) return []; // Prevent deep recursion
  const parentTime = new Date(parent.timestamp).getTime();
  const parentDestPort = parent.request.destPort;
  const children: ChainNode[] = [];

  for (const ex of all) {
    if (used.has(ex.id) || ex.id === parent.id) continue;
    if (children.length >= 10) break; // Limit children per node
    const exTime = new Date(ex.timestamp).getTime();

    // Must be within the time window after the parent
    if (exTime < parentTime) continue;
    if (exTime > parentTime + windowMs + (parent.response?.duration || 100)) break; // sorted, so no more matches

    // The source port of the child should be from the same server that received the parent
    // (the server on destPort received parent's request, then made this outgoing request)
    if (ex.request.destPort !== parentDestPort) {
      used.add(ex.id);
      const subChildren = findChildren(ex, all, used, windowMs, depth + 1);
      children.push({
        exchange: ex,
        children: subChildren,
        totalDuration: calculateTotalDuration(ex, subChildren),
      });
    }
  }

  return children;
}

function calculateTotalDuration(ex: CapturedExchange, children: ChainNode[]): number {
  let total = ex.response?.duration || 0;
  for (const child of children) {
    total += child.totalDuration;
  }
  return total;
}

export function RequestChainView({ exchanges, onSelect }: { exchanges: CapturedExchange[]; onSelect: (ex: CapturedExchange) => void }) {
  const chains = useMemo(() => detectChains(exchanges), [exchanges]);

  if (chains.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No request chains detected. Chains appear when a server receives a request and makes subsequent outgoing requests.</div>;
  }

  return (
    <div className="space-y-3">
      {chains.map((chain) => (
        <div key={chain.exchange.id} className="rounded-lg border border-border p-3">
          <ChainNodeView node={chain} level={0} onSelect={onSelect} />
        </div>
      ))}
    </div>
  );
}

function ChainNodeView({ node, level, onSelect }: { node: ChainNode; level: number; onSelect: (ex: CapturedExchange) => void }) {
  const ex = node.exchange;
  return (
    <div style={{ marginLeft: level * 20 }}>
      <div
        className="flex items-center gap-2 py-1 px-2 rounded hover:bg-accent/50 cursor-pointer text-xs"
        onClick={() => onSelect(ex)}
      >
        {level > 0 && <span className="text-muted-foreground">{'└─'}</span>}
        <span className={cn('font-bold font-mono', METHOD_COLORS[ex.request.method] || 'text-zinc-500')}>{ex.request.method}</span>
        <span className="font-mono truncate flex-1">{ex.request.path}</span>
        {ex.response && (
          <>
            <span className={cn('font-mono font-bold', ex.response.statusCode >= 400 ? 'text-red-500' : 'text-green-500')}>{ex.response.statusCode}</span>
            <span className="font-mono text-muted-foreground">{ex.response.duration}ms</span>
          </>
        )}
        {ex.sourceProcess && <span className="text-violet-500 text-[10px]">{ex.sourceProcess.name}</span>}
      </div>
      {node.children.map((child) => (
        <ChainNodeView key={child.exchange.id} node={child} level={level + 1} onSelect={onSelect} />
      ))}
    </div>
  );
}
