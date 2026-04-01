import { cn } from '@/lib/utils';
import { normalizeEndpoint } from '@/lib/smart-grouping';
import type { CapturedExchange } from '../../shared/types';

interface BenchmarkResult {
  endpoint: string;
  method: string;
  beforeAvg: number;
  afterAvg: number;
  beforeP95: number;
  afterP95: number;
  beforeErrors: number;
  afterErrors: number;
  beforeCount: number;
  afterCount: number;
  changePercent: number;
  status: 'improved' | 'regressed' | 'stable';
}

function getStats(exchanges: CapturedExchange[]) {
  const groups = new Map<string, CapturedExchange[]>();
  for (const ex of exchanges) {
    if (!ex.response) continue;
    const key = `${ex.request.method} ${normalizeEndpoint(ex.request.path)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(ex);
  }
  return groups;
}

export function ABBenchmark({ beforeExchanges, afterExchanges, beforeLabel, afterLabel, onClose }: {
  beforeExchanges: CapturedExchange[];
  afterExchanges: CapturedExchange[];
  beforeLabel: string;
  afterLabel: string;
  onClose: () => void;
}) {
  const before = getStats(beforeExchanges);
  const after = getStats(afterExchanges);
  const allKeys = new Set([...before.keys(), ...after.keys()]);

  const results: BenchmarkResult[] = [];
  let improved = 0, regressed = 0, stable = 0;

  for (const key of allKeys) {
    const [method, ...pathParts] = key.split(' ');
    const bExs = before.get(key) || [];
    const aExs = after.get(key) || [];

    const bDurations = bExs.map((e) => e.response!.duration).sort((a, b) => a - b);
    const aDurations = aExs.map((e) => e.response!.duration).sort((a, b) => a - b);

    const bAvg = bDurations.length ? bDurations.reduce((a, b) => a + b, 0) / bDurations.length : 0;
    const aAvg = aDurations.length ? aDurations.reduce((a, b) => a + b, 0) / aDurations.length : 0;
    const bP95 = bDurations.length ? bDurations[Math.floor(bDurations.length * 0.95)] : 0;
    const aP95 = aDurations.length ? aDurations[Math.floor(aDurations.length * 0.95)] : 0;
    const bErrors = bExs.filter((e) => e.response!.statusCode >= 400).length;
    const aErrors = aExs.filter((e) => e.response!.statusCode >= 400).length;

    const changePercent = bAvg > 0 ? Math.round(((aAvg - bAvg) / bAvg) * 100) : 0;
    const status = changePercent > 20 ? 'regressed' : changePercent < -20 ? 'improved' : 'stable';

    if (status === 'improved') improved++;
    if (status === 'regressed') regressed++;
    if (status === 'stable') stable++;

    results.push({
      endpoint: pathParts.join(' '),
      method,
      beforeAvg: Math.round(bAvg),
      afterAvg: Math.round(aAvg),
      beforeP95: Math.round(bP95),
      afterP95: Math.round(aP95),
      beforeErrors: bErrors,
      afterErrors: aErrors,
      beforeCount: bExs.length,
      afterCount: aExs.length,
      changePercent,
      status,
    });
  }

  results.sort((a, b) => b.changePercent - a.changePercent);

  return (
    <div className="rounded-xl border border-border bg-card shadow-xs">
      <div className="flex items-center justify-between px-5 min-h-14 border-b border-border">
        <div>
          <h3 className="text-base font-semibold">A/B Performance Benchmark</h3>
          <div className="flex gap-4 text-xs mt-0.5">
            <span className="text-green-500 font-medium">{improved} improved</span>
            <span className="text-red-500 font-medium">{regressed} regressed</span>
            <span className="text-muted-foreground">{stable} stable</span>
          </div>
        </div>
        <button className="cursor-pointer text-sm text-muted-foreground hover:text-foreground" onClick={onClose}>Close</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="text-left py-2 px-3 font-medium">Endpoint</th>
              <th className="text-right py-2 px-3 font-medium">{beforeLabel} Avg</th>
              <th className="text-right py-2 px-3 font-medium">{afterLabel} Avg</th>
              <th className="text-right py-2 px-3 font-medium">Change</th>
              <th className="text-right py-2 px-3 font-medium">{beforeLabel} P95</th>
              <th className="text-right py-2 px-3 font-medium">{afterLabel} P95</th>
              <th className="text-right py-2 px-3 font-medium">Errors</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={`${r.method} ${r.endpoint}`} className={cn('border-b border-border/30', r.status === 'regressed' && 'bg-red-500/5', r.status === 'improved' && 'bg-green-500/5')}>
                <td className="py-2 px-3 font-mono"><span className="font-bold">{r.method}</span> {r.endpoint}</td>
                <td className="py-2 px-3 font-mono text-right">{r.beforeAvg}ms <span className="text-muted-foreground">({r.beforeCount})</span></td>
                <td className="py-2 px-3 font-mono text-right">{r.afterAvg}ms <span className="text-muted-foreground">({r.afterCount})</span></td>
                <td className={cn('py-2 px-3 font-mono text-right font-bold', r.status === 'regressed' ? 'text-red-500' : r.status === 'improved' ? 'text-green-500' : 'text-muted-foreground')}>
                  {r.changePercent > 0 ? '+' : ''}{r.changePercent}%
                </td>
                <td className="py-2 px-3 font-mono text-right text-muted-foreground">{r.beforeP95}ms</td>
                <td className="py-2 px-3 font-mono text-right text-muted-foreground">{r.afterP95}ms</td>
                <td className="py-2 px-3 font-mono text-right">
                  {r.beforeErrors > 0 || r.afterErrors > 0 ? (
                    <span className={cn(r.afterErrors > r.beforeErrors ? 'text-red-500' : 'text-green-500')}>
                      {r.beforeErrors} → {r.afterErrors}
                    </span>
                  ) : <span className="text-muted-foreground">0</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
