import { useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCaptureStore } from '@/hooks/use-capture-store';

type SortKey = 'endpoint' | 'count' | 'avgLatency' | 'p95Latency' | 'errorRate';

export function EndpointStats({ onFilterEndpoint }: { onFilterEndpoint: (endpoint: string) => void }) {
  const getEndpointStats = useCaptureStore((s) => s.getEndpointStats);
  const stats = getEndpointStats();
  const [sortKey, setSortKey] = useState<SortKey>('count');
  const [sortAsc, setSortAsc] = useState(false);

  const sorted = [...stats].sort((a, b) => {
    const mul = sortAsc ? 1 : -1;
    if (sortKey === 'endpoint') return mul * a.endpoint.localeCompare(b.endpoint);
    return mul * ((a[sortKey] as number) - (b[sortKey] as number));
  });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(false); }
  };

  if (stats.length === 0) return <div className="text-center py-12 text-sm text-muted-foreground">No endpoint data yet</div>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border text-muted-foreground uppercase">
            {([['endpoint', 'Endpoint'], ['count', 'Count'], ['avgLatency', 'Avg'], ['p95Latency', 'P95'], ['errorRate', 'Errors']] as [SortKey, string][]).map(([key, label]) => (
              <th key={key} className="px-3 py-2 text-left font-medium cursor-pointer hover:text-foreground" onClick={() => toggleSort(key)}>
                <span className="inline-flex items-center gap-1">{label}<ArrowUpDown className="size-3 opacity-40" /></span>
              </th>
            ))}
            <th className="px-3 py-2 text-left font-medium">Min</th>
            <th className="px-3 py-2 text-left font-medium">Max</th>
            <th className="px-3 py-2 text-left font-medium">Last</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((stat) => (
            <tr key={`${stat.method} ${stat.endpoint}`} className="border-b border-border/50 hover:bg-accent/50 cursor-pointer" onClick={() => onFilterEndpoint(stat.endpoint)}>
              <td className="px-3 py-2 font-mono"><span className="font-bold text-foreground">{stat.method}</span> <span className="text-muted-foreground">{stat.endpoint}</span></td>
              <td className="px-3 py-2 font-mono font-bold">{stat.count}</td>
              <td className="px-3 py-2 font-mono">{stat.avgLatency}ms</td>
              <td className="px-3 py-2 font-mono">{stat.p95Latency}ms</td>
              <td className="px-3 py-2"><span className={cn('font-mono', stat.errorRate > 0 ? 'text-red-500 font-bold' : 'text-muted-foreground')}>{stat.errorRate}%</span></td>
              <td className="px-3 py-2 font-mono text-muted-foreground">{stat.minLatency}ms</td>
              <td className="px-3 py-2 font-mono text-muted-foreground">{stat.maxLatency}ms</td>
              <td className="px-3 py-2 font-mono text-muted-foreground">{new Date(stat.lastCalled).toLocaleTimeString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
