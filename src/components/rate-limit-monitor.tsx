import { useMemo } from 'react';
import { Gauge, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { normalizeEndpoint } from '@/lib/smart-grouping';
import type { CapturedExchange } from '../../shared/types';

const RATE_LIMIT_HEADERS = [
  'x-ratelimit-remaining', 'x-rate-limit-remaining', 'ratelimit-remaining',
  'x-ratelimit-limit', 'x-rate-limit-limit', 'ratelimit-limit',
  'retry-after', 'x-retry-after',
];

interface RateLimitInfo {
  endpoint: string;
  limit: number | null;
  remaining: number | null;
  retryAfter: number | null;
  usagePercent: number;
  requestsInWindow: number;
  lastUpdated: string;
  minutesUntilExhausted: number | null;
}

export function RateLimitMonitor({ exchanges }: { exchanges: CapturedExchange[] }) {
  const rateLimits = useMemo(() => {
    // Group by host/API to find rate limit info
    const byHost = new Map<string, CapturedExchange[]>();
    for (const ex of exchanges) {
      if (!ex.response) continue;
      const host = ex.request.host || ex.request.destIp;
      if (!byHost.has(host)) byHost.set(host, []);
      byHost.get(host)!.push(ex);
    }

    const results: RateLimitInfo[] = [];

    for (const [host, exs] of byHost) {
      // Find the most recent exchange with rate limit headers
      let limit: number | null = null;
      let remaining: number | null = null;
      let retryAfter: number | null = null;
      let lastUpdated = '';

      // Check from most recent to oldest
      for (let i = exs.length - 1; i >= 0; i--) {
        const headers = exs[i].response!.headers;
        for (const [key, val] of Object.entries(headers)) {
          const k = key.toLowerCase();
          if ((k === 'x-ratelimit-limit' || k === 'x-rate-limit-limit' || k === 'ratelimit-limit') && !limit) {
            limit = parseInt(val, 10);
            lastUpdated = exs[i].timestamp;
          }
          if ((k === 'x-ratelimit-remaining' || k === 'x-rate-limit-remaining' || k === 'ratelimit-remaining') && remaining === null) {
            remaining = parseInt(val, 10);
          }
          if ((k === 'retry-after' || k === 'x-retry-after') && !retryAfter) {
            retryAfter = parseInt(val, 10);
          }
        }
        if (limit !== null && remaining !== null) break;
      }

      if (limit === null && remaining === null) continue;

      // Calculate usage
      const usagePercent = limit && remaining !== null ? Math.round(((limit - remaining) / limit) * 100) : 0;

      // Estimate time until exhausted based on request rate
      const recentWindow = 60000; // last 60 seconds
      const now = Date.now();
      const recentCount = exs.filter((e) => now - new Date(e.timestamp).getTime() < recentWindow).length;
      const rps = recentCount / 60;
      const minutesUntilExhausted = remaining !== null && rps > 0 ? Math.round(remaining / rps / 60) : null;

      results.push({
        endpoint: host,
        limit,
        remaining,
        retryAfter,
        usagePercent,
        requestsInWindow: recentCount,
        lastUpdated,
        minutesUntilExhausted,
      });
    }

    return results.sort((a, b) => b.usagePercent - a.usagePercent);
  }, [exchanges]);

  if (rateLimits.length === 0) {
    return (
      <div className="text-center py-8 space-y-1">
        <Gauge className="size-6 text-muted-foreground/20 mx-auto" />
        <p className="text-xs text-muted-foreground">No rate limit headers detected</p>
        <p className="text-[10px] text-muted-foreground/60">Rate limits appear when APIs include X-RateLimit-Remaining headers</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {rateLimits.map((rl) => (
        <div key={rl.endpoint} className={cn('rounded-lg border p-3', rl.usagePercent > 80 ? 'border-red-500/30 bg-red-500/5' : rl.usagePercent > 50 ? 'border-yellow-500/30 bg-yellow-500/5' : 'border-border')}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-mono font-medium">{rl.endpoint}</span>
            {rl.usagePercent > 80 && <AlertTriangle className="size-3.5 text-red-500" />}
          </div>

          {/* Progress bar */}
          <div className="h-3 bg-muted rounded-full overflow-hidden mb-2">
            <div
              className={cn('h-full rounded-full transition-all', rl.usagePercent > 80 ? 'bg-red-500' : rl.usagePercent > 50 ? 'bg-yellow-500' : 'bg-green-500')}
              style={{ width: `${Math.min(rl.usagePercent, 100)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px]">
            <span className="text-muted-foreground">
              {rl.remaining !== null && rl.limit ? `${rl.remaining}/${rl.limit} remaining` : 'Unknown limit'}
            </span>
            <span className={cn('font-bold', rl.usagePercent > 80 ? 'text-red-500' : rl.usagePercent > 50 ? 'text-yellow-500' : 'text-green-500')}>
              {rl.usagePercent}% used
            </span>
          </div>

          {rl.minutesUntilExhausted !== null && rl.minutesUntilExhausted < 30 && (
            <div className="mt-1.5 text-[10px] text-red-500 font-medium">
              At current rate, exhausted in ~{rl.minutesUntilExhausted} minutes
            </div>
          )}

          {rl.retryAfter && (
            <div className="mt-1 text-[10px] text-yellow-500">
              Retry-After: {rl.retryAfter}s
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
