import { useMemo } from 'react';
import { FileWarning, TrendingDown, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { cn } from '@/lib/utils';
import { normalizeEndpoint } from '@/lib/smart-grouping';
import type { CapturedExchange } from '../../shared/types';

interface PayloadInfo {
  endpoint: string;
  method: string;
  avgResponseSize: number;
  maxResponseSize: number;
  avgFieldCount: number;
  totalTransferred: number;
  count: number;
  hints: string[];
}

export function PayloadAnalyzer({ exchanges }: { exchanges: CapturedExchange[] }) {
  const analysis = useMemo(() => {
    const groups = new Map<string, CapturedExchange[]>();
    for (const ex of exchanges) {
      if (!ex.response?.body) continue;
      const key = `${ex.request.method} ${normalizeEndpoint(ex.request.path)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ex);
    }

    const results: PayloadInfo[] = [];

    for (const [key, exs] of groups) {
      const [method, ...pathParts] = key.split(' ');
      const endpoint = pathParts.join(' ');
      const sizes = exs.map((e) => e.response!.body!.length);
      const avgSize = sizes.reduce((a, b) => a + b, 0) / sizes.length;
      const maxSize = Math.max(...sizes);
      const totalTransferred = sizes.reduce((a, b) => a + b, 0);

      // Count JSON fields in responses
      let avgFieldCount = 0;
      const fieldCounts: number[] = [];
      for (const ex of exs) {
        try {
          const obj = JSON.parse(ex.response!.body!);
          const count = countFields(obj);
          fieldCounts.push(count);
        } catch { /* not JSON */ }
      }
      if (fieldCounts.length > 0) {
        avgFieldCount = Math.round(fieldCounts.reduce((a, b) => a + b, 0) / fieldCounts.length);
      }

      // Generate optimization hints
      const hints: string[] = [];

      if (avgSize > 50000) {
        hints.push(`Large responses (avg ${formatBytes(avgSize)}). Consider pagination or field selection.`);
      }

      if (avgFieldCount > 30) {
        hints.push(`${avgFieldCount} fields per response. Consider adding ?fields= parameter to let clients request only what they need.`);
      }

      // Check for large arrays in response
      for (const ex of exs.slice(0, 3)) {
        try {
          const obj = JSON.parse(ex.response!.body!);
          const largeArrays = findLargeArrays(obj);
          for (const { path, length } of largeArrays) {
            if (length > 50) {
              hints.push(`Array "${path}" has ${length} items. Consider pagination (?limit=&offset=).`);
              break;
            }
          }
        } catch { /* not JSON */ }
      }

      // Duplicated data detection
      if (exs.length >= 2) {
        try {
          const body1 = JSON.parse(exs[0].response!.body!);
          const body2 = JSON.parse(exs[1].response!.body!);
          const overlap = findOverlap(body1, body2);
          if (overlap > 80 && avgSize > 5000) {
            hints.push(`${overlap}% of response data is identical between calls. Consider caching or ETags.`);
          }
        } catch { /* not JSON */ }
      }

      results.push({ endpoint, method, avgResponseSize: avgSize, maxResponseSize: maxSize, avgFieldCount, totalTransferred, count: exs.length, hints });
    }

    return results.sort((a, b) => b.avgResponseSize - a.avgResponseSize);
  }, [exchanges]);

  if (analysis.length === 0) {
    return <div className="text-center py-8 text-xs text-muted-foreground">No response data to analyze</div>;
  }

  // Chart data - top 10 by size
  const chartData = analysis.slice(0, 10).map((a) => ({
    name: `${a.method} ${a.endpoint}`.substring(0, 30),
    size: Math.round(a.avgResponseSize / 1024),
  }));

  const totalWithHints = analysis.filter((a) => a.hints.length > 0).length;

  return (
    <div className="space-y-4">
      {/* Size chart */}
      {chartData.length > 1 && (
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase mb-2">Response Size by Endpoint (KB)</h4>
          <div className="h-[150px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical">
                <XAxis type="number" tick={{ fontSize: 9 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 9 }} width={150} />
                <Tooltip contentStyle={{ background: 'var(--background)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 11 }} formatter={(v: number) => `${v}KB`} />
                <Bar dataKey="size" fill="#3b82f6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Optimization hints */}
      {totalWithHints > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase mb-2">
            <TrendingDown className="size-3 inline mr-1" />
            Optimization Hints ({totalWithHints} endpoints)
          </h4>
          <div className="space-y-2">
            {analysis.filter((a) => a.hints.length > 0).map((a) => (
              <div key={`${a.method} ${a.endpoint}`} className="rounded-lg border border-border p-3">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-mono font-medium"><span className="font-bold">{a.method}</span> {a.endpoint}</span>
                  <span className="text-[10px] text-muted-foreground">avg {formatBytes(a.avgResponseSize)} | {a.avgFieldCount} fields | {a.count} calls</span>
                </div>
                {a.hints.map((hint, i) => (
                  <div key={i} className="flex items-start gap-2 text-[11px] text-yellow-600 dark:text-yellow-400 mt-1">
                    <AlertTriangle className="size-3 shrink-0 mt-0.5" />
                    <span>{hint}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary table */}
      <div>
        <h4 className="text-xs font-semibold text-muted-foreground uppercase mb-2">All Endpoints by Size</h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="text-left py-1.5 px-2 font-medium">Endpoint</th>
              <th className="text-right py-1.5 px-2 font-medium">Avg Size</th>
              <th className="text-right py-1.5 px-2 font-medium">Fields</th>
              <th className="text-right py-1.5 px-2 font-medium">Total</th>
              <th className="text-right py-1.5 px-2 font-medium">Calls</th>
            </tr>
          </thead>
          <tbody>
            {analysis.map((a) => (
              <tr key={`${a.method} ${a.endpoint}`} className="border-b border-border/30">
                <td className="py-1.5 px-2 font-mono"><span className="font-bold">{a.method}</span> {a.endpoint}</td>
                <td className={cn('py-1.5 px-2 font-mono text-right', a.avgResponseSize > 50000 && 'text-red-500 font-bold')}>{formatBytes(a.avgResponseSize)}</td>
                <td className={cn('py-1.5 px-2 font-mono text-right', a.avgFieldCount > 30 && 'text-yellow-500')}>{a.avgFieldCount}</td>
                <td className="py-1.5 px-2 font-mono text-right text-muted-foreground">{formatBytes(a.totalTransferred)}</td>
                <td className="py-1.5 px-2 font-mono text-right text-muted-foreground">{a.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function countFields(obj: unknown, depth = 0): number {
  if (depth > 5 || !obj || typeof obj !== 'object') return 0;
  if (Array.isArray(obj)) return obj.length > 0 ? countFields(obj[0], depth + 1) : 0;
  let count = 0;
  for (const val of Object.values(obj)) {
    count++;
    if (typeof val === 'object' && val) count += countFields(val, depth + 1);
  }
  return count;
}

function findLargeArrays(obj: unknown, path = '', depth = 0): Array<{ path: string; length: number }> {
  if (depth > 3 || !obj || typeof obj !== 'object') return [];
  const results: Array<{ path: string; length: number }> = [];
  if (Array.isArray(obj)) {
    if (obj.length > 20) results.push({ path: path || 'root', length: obj.length });
    return results;
  }
  for (const [key, val] of Object.entries(obj)) {
    results.push(...findLargeArrays(val, path ? `${path}.${key}` : key, depth + 1));
  }
  return results;
}

function findOverlap(a: unknown, b: unknown): number {
  const aStr = JSON.stringify(a);
  const bStr = JSON.stringify(b);
  const shorter = aStr.length < bStr.length ? aStr : bStr;
  const longer = aStr.length < bStr.length ? bStr : aStr;
  let match = 0;
  for (let i = 0; i < shorter.length; i++) {
    if (shorter[i] === longer[i]) match++;
  }
  return Math.round((match / shorter.length) * 100);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
