import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { normalizeEndpoint } from '@/lib/smart-grouping';
import type { CapturedExchange } from '../../shared/types';

interface EndpointHealth {
  endpoint: string;
  method: string;
  score: number;
  errorRate: number;
  avgLatency: number;
  p95Latency: number;
  variance: number;
  count: number;
  trend: number[]; // last 10 latency values for sparkline
}

function calculateHealthScore(
  errorRate: number,
  p95Latency: number,
  avgLatency: number,
  variance: number,
  count: number,
): number {
  // Error rate score (40% weight): 0 errors = 100, >10% errors = 0
  const errorScore = Math.max(0, 100 - errorRate * 10);

  // Latency score (30% weight): based on absolute p95
  // <100ms = 100, >2000ms = 0
  const latencyScore = Math.max(0, Math.min(100, 100 - (p95Latency - 100) / 19));

  // Consistency score (20% weight): low variance = good
  const cv = avgLatency > 0 ? (Math.sqrt(variance) / avgLatency) * 100 : 0;
  const consistencyScore = Math.max(0, Math.min(100, 100 - cv));

  // Availability score (10% weight): enough samples = good
  const availabilityScore = Math.min(100, count * 10);

  return Math.round(errorScore * 0.4 + latencyScore * 0.3 + consistencyScore * 0.2 + availabilityScore * 0.1);
}

export function HealthDashboard({ exchanges }: { exchanges: CapturedExchange[] }) {
  const healthData = useMemo(() => {
    const groups = new Map<string, CapturedExchange[]>();
    for (const ex of exchanges) {
      const normalized = normalizeEndpoint(ex.request.path);
      const key = `${ex.request.method} ${normalized}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ex);
    }

    const results: EndpointHealth[] = [];
    for (const [key, exs] of groups) {
      const [method, ...pathParts] = key.split(' ');
      const endpoint = pathParts.join(' ');
      const withResponse = exs.filter((e) => e.response);
      if (withResponse.length === 0) continue;

      const durations = withResponse.map((e) => e.response!.duration);
      const sorted = [...durations].sort((a, b) => a - b);
      const errors = withResponse.filter((e) => e.response!.statusCode >= 400);
      const errorRate = (errors.length / withResponse.length) * 100;
      const avgLatency = durations.reduce((a, b) => a + b, 0) / durations.length;
      const p95Latency = sorted[Math.floor(sorted.length * 0.95)] || 0;
      const variance = durations.reduce((sum, d) => sum + Math.pow(d - avgLatency, 2), 0) / durations.length;
      const trend = durations.slice(-10);

      results.push({
        endpoint,
        method,
        score: calculateHealthScore(errorRate, p95Latency, avgLatency, variance, withResponse.length),
        errorRate: Math.round(errorRate * 10) / 10,
        avgLatency: Math.round(avgLatency),
        p95Latency: Math.round(p95Latency),
        variance,
        count: withResponse.length,
        trend,
      });
    }

    return results.sort((a, b) => a.score - b.score); // Worst first
  }, [exchanges]);

  if (healthData.length === 0) {
    return <div className="text-center py-8 text-sm text-muted-foreground">No endpoint data yet</div>;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {healthData.map((ep) => (
        <div key={`${ep.method} ${ep.endpoint}`} className="rounded-lg border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-bold text-muted-foreground">{ep.method}</span>
              <span className="text-xs font-mono truncate" title={ep.endpoint}>{ep.endpoint}</span>
            </div>
            <div className={cn(
              'size-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
              ep.score >= 80 ? 'bg-green-500/10 text-green-500' :
              ep.score >= 50 ? 'bg-yellow-500/10 text-yellow-500' :
              'bg-red-500/10 text-red-500',
            )}>
              {ep.score}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-[10px]">
            <div>
              <div className="text-muted-foreground">Avg</div>
              <div className="font-mono font-medium">{ep.avgLatency}ms</div>
            </div>
            <div>
              <div className="text-muted-foreground">P95</div>
              <div className="font-mono font-medium">{ep.p95Latency}ms</div>
            </div>
            <div>
              <div className="text-muted-foreground">Errors</div>
              <div className={cn('font-mono font-medium', ep.errorRate > 0 && 'text-red-500')}>{ep.errorRate}%</div>
            </div>
            <div>
              <div className="text-muted-foreground">Calls</div>
              <div className="font-mono font-medium">{ep.count}</div>
            </div>
          </div>

          {/* Sparkline */}
          {ep.trend.length > 1 && (
            <div className="mt-2 h-6">
              <Sparkline data={ep.trend} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Sparkline({ data }: { data: number[] }) {
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const w = 100;
  const h = 24;

  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / range) * h;
    return `${x},${y}`;
  }).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full" preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-primary/40" />
    </svg>
  );
}
