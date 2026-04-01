import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { CapturedExchange } from '../../shared/types';

interface FlowNode { id: string; label: string; type: 'source' | 'target'; count: number; hasErrors: boolean; }
interface FlowEdge { from: string; to: string; count: number; hasErrors: boolean; }

export function FlowMap({ exchanges }: { exchanges: CapturedExchange[] }) {
  const { sources, targets, edges, maxCount } = useMemo(() => {
    const nodeMap = new Map<string, FlowNode>();
    const edgeMap = new Map<string, FlowEdge>();

    for (const ex of exchanges) {
      const sourceName = ex.sourceProcess?.name || ex.request.sourceIp;
      const targetName = ex.request.host || ex.request.destIp;
      const isError = ex.response && ex.response.statusCode >= 400;

      if (!nodeMap.has(`s:${sourceName}`)) nodeMap.set(`s:${sourceName}`, { id: sourceName, label: sourceName, type: 'source', count: 0, hasErrors: false });
      const src = nodeMap.get(`s:${sourceName}`)!;
      src.count++;
      if (isError) src.hasErrors = true;

      if (!nodeMap.has(`t:${targetName}`)) nodeMap.set(`t:${targetName}`, { id: targetName, label: targetName, type: 'target', count: 0, hasErrors: false });
      const tgt = nodeMap.get(`t:${targetName}`)!;
      tgt.count++;
      if (isError) tgt.hasErrors = true;

      const ek = `${sourceName}->${targetName}`;
      if (!edgeMap.has(ek)) edgeMap.set(ek, { from: sourceName, to: targetName, count: 0, hasErrors: false });
      const edge = edgeMap.get(ek)!;
      edge.count++;
      if (isError) edge.hasErrors = true;
    }

    const allNodes = [...nodeMap.values()];
    return {
      sources: allNodes.filter((n) => n.type === 'source'),
      targets: allNodes.filter((n) => n.type === 'target'),
      edges: [...edgeMap.values()],
      maxCount: Math.max(...[...edgeMap.values()].map((e) => e.count), 1),
    };
  }, [exchanges]);

  if (sources.length === 0) return <div className="text-center py-12 text-sm text-muted-foreground">No flow data yet</div>;

  const h = Math.max(sources.length, targets.length) * 80 + 40;

  return (
    <div className="overflow-auto">
      <svg width={600} height={h} className="mx-auto">
        {edges.map((edge) => {
          const si = sources.findIndex((n) => n.id === edge.from);
          const ti = targets.findIndex((n) => n.id === edge.to);
          if (si < 0 || ti < 0) return null;
          return (
            <g key={`${edge.from}-${edge.to}`}>
              <line x1={130} y1={40 + si * 80} x2={470} y2={40 + ti * 80} stroke={edge.hasErrors ? '#ef4444' : '#22c55e'} strokeWidth={Math.max(1, (edge.count / maxCount) * 6)} opacity={0.4} />
              <text x={300} y={(40 + si * 80 + 40 + ti * 80) / 2 - 5} textAnchor="middle" className="fill-muted-foreground text-[10px]">{edge.count}x</text>
            </g>
          );
        })}
        {sources.map((node, i) => (
          <g key={node.id} transform={`translate(30, ${20 + i * 80})`}>
            <rect width={100} height={40} rx={8} className="fill-blue-500/10 stroke-blue-500/30" strokeWidth={1} />
            <text x={50} y={18} textAnchor="middle" className="fill-foreground text-[11px] font-medium">{node.label}</text>
            <text x={50} y={32} textAnchor="middle" className="fill-muted-foreground text-[10px]">{node.count} reqs</text>
          </g>
        ))}
        {targets.map((node, i) => (
          <g key={node.id} transform={`translate(470, ${20 + i * 80})`}>
            <rect width={100} height={40} rx={8} className={cn(node.hasErrors ? 'fill-red-500/10 stroke-red-500/30' : 'fill-green-500/10 stroke-green-500/30')} strokeWidth={1} />
            <text x={50} y={18} textAnchor="middle" className="fill-foreground text-[11px] font-medium">{node.label}</text>
            <text x={50} y={32} textAnchor="middle" className="fill-muted-foreground text-[10px]">{node.count} reqs</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
