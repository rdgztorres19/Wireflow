import { normalizeEndpoint } from './smart-grouping';
import type { CapturedExchange } from '../../shared/types';

export interface ErrorPattern {
  type: 'temporal' | 'by_source' | 'by_payload_size' | 'cascade';
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  data: Record<string, unknown>;
}

export function analyzeErrorPatterns(exchanges: CapturedExchange[]): ErrorPattern[] {
  const errors = exchanges.filter((e) => e.response && e.response.statusCode >= 400);
  if (errors.length < 3) return [];

  const patterns: ErrorPattern[] = [];

  // 1. Temporal patterns - errors concentrated in time windows
  const hourBuckets = new Map<number, number>();
  for (const err of errors) {
    const hour = new Date(err.timestamp).getHours();
    hourBuckets.set(hour, (hourBuckets.get(hour) || 0) + 1);
  }
  const avgPerHour = errors.length / 24;
  for (const [hour, count] of hourBuckets) {
    if (count > avgPerHour * 3 && count >= 3) {
      patterns.push({
        type: 'temporal',
        title: `Errors spike at ${hour}:00`,
        description: `${count} errors between ${hour}:00-${hour + 1}:00 (${Math.round(count / errors.length * 100)}% of all errors)`,
        severity: count > avgPerHour * 5 ? 'critical' : 'warning',
        data: { hour, count, total: errors.length },
      });
    }
  }

  // 2. Errors by source process
  const bySource = new Map<string, number>();
  for (const err of errors) {
    const source = err.sourceProcess?.name || err.request.sourceIp;
    bySource.set(source, (bySource.get(source) || 0) + 1);
  }
  for (const [source, count] of bySource) {
    if (count > errors.length * 0.6 && bySource.size > 1) {
      patterns.push({
        type: 'by_source',
        title: `Most errors from "${source}"`,
        description: `${count}/${errors.length} errors (${Math.round(count / errors.length * 100)}%) originate from ${source}`,
        severity: 'warning',
        data: { source, count, total: errors.length },
      });
    }
  }

  // 3. Errors by payload size
  const withBody = errors.filter((e) => e.request.body);
  if (withBody.length >= 3) {
    const avgSize = withBody.reduce((sum, e) => sum + (e.request.body?.length || 0), 0) / withBody.length;
    const allWithBody = exchanges.filter((e) => e.request.body);
    const globalAvgSize = allWithBody.length > 0 ? allWithBody.reduce((sum, e) => sum + (e.request.body?.length || 0), 0) / allWithBody.length : 0;

    if (avgSize > globalAvgSize * 2 && globalAvgSize > 0) {
      patterns.push({
        type: 'by_payload_size',
        title: 'Large payloads fail more',
        description: `Failed requests avg ${Math.round(avgSize / 1024)}KB body vs ${Math.round(globalAvgSize / 1024)}KB for successful ones`,
        severity: 'info',
        data: { errorAvgSize: avgSize, successAvgSize: globalAvgSize },
      });
    }
  }

  // 4. Cascade detection - endpoint B starts failing after endpoint A fails
  const errorsByEndpoint = new Map<string, CapturedExchange[]>();
  for (const err of errors) {
    const key = normalizeEndpoint(err.request.path);
    if (!errorsByEndpoint.has(key)) errorsByEndpoint.set(key, []);
    errorsByEndpoint.get(key)!.push(err);
  }

  const endpoints = [...errorsByEndpoint.keys()];
  for (let i = 0; i < endpoints.length; i++) {
    for (let j = i + 1; j < endpoints.length; j++) {
      const errorsA = errorsByEndpoint.get(endpoints[i])!;
      const errorsB = errorsByEndpoint.get(endpoints[j])!;

      // Check if B's errors consistently follow A's errors within 5 seconds
      let cascadeCount = 0;
      for (const errA of errorsA) {
        const tA = new Date(errA.timestamp).getTime();
        const hasFollowing = errorsB.some((errB) => {
          const tB = new Date(errB.timestamp).getTime();
          return tB > tA && tB < tA + 5000;
        });
        if (hasFollowing) cascadeCount++;
      }

      if (cascadeCount >= 3 && cascadeCount > errorsA.length * 0.5) {
        patterns.push({
          type: 'cascade',
          title: `Cascade: ${endpoints[i]} → ${endpoints[j]}`,
          description: `When ${endpoints[i]} fails, ${endpoints[j]} fails within 5s (${cascadeCount} times)`,
          severity: 'critical',
          data: { from: endpoints[i], to: endpoints[j], count: cascadeCount },
        });
      }
    }
  }

  return patterns.sort((a, b) => {
    const sev = { critical: 0, warning: 1, info: 2 };
    return sev[a.severity] - sev[b.severity];
  });
}

export function getErrorTimeline(exchanges: CapturedExchange[]): Array<{ time: string; count: number }> {
  const errors = exchanges.filter((e) => e.response && e.response.statusCode >= 400);
  const buckets = new Map<string, number>();

  for (const err of errors) {
    const d = new Date(err.timestamp);
    const key = `${d.getHours().toString().padStart(2, '0')}:${(Math.floor(d.getMinutes() / 5) * 5).toString().padStart(2, '0')}`;
    buckets.set(key, (buckets.get(key) || 0) + 1);
  }

  return [...buckets.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([time, count]) => ({ time, count }));
}
