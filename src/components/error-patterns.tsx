import { useMemo } from 'react';
import { AlertTriangle, Clock, Users, FileWarning, Zap } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { cn } from '@/lib/utils';
import { analyzeErrorPatterns, getErrorTimeline, type ErrorPattern } from '@/lib/error-analyzer';
import type { CapturedExchange } from '../../shared/types';

const PATTERN_ICONS = {
  temporal: Clock,
  by_source: Users,
  by_payload_size: FileWarning,
  cascade: Zap,
};

const SEVERITY_COLORS = {
  info: 'text-blue-500 bg-blue-500/10',
  warning: 'text-yellow-500 bg-yellow-500/10',
  critical: 'text-red-500 bg-red-500/10',
};

export function ErrorPatterns({ exchanges }: { exchanges: CapturedExchange[] }) {
  const patterns = useMemo(() => analyzeErrorPatterns(exchanges), [exchanges]);
  const timeline = useMemo(() => getErrorTimeline(exchanges), [exchanges]);
  const errorCount = exchanges.filter((e) => e.response && e.response.statusCode >= 400).length;

  if (errorCount === 0) {
    return <div className="text-center py-8 text-sm text-green-500">No errors detected</div>;
  }

  return (
    <div className="space-y-4">
      {/* Error timeline chart */}
      {timeline.length > 2 && (
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase mb-2">Errors Over Time</h4>
          <div className="h-[120px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeline}>
                <XAxis dataKey="time" tick={{ fontSize: 9 }} />
                <YAxis tick={{ fontSize: 9 }} width={25} />
                <Tooltip contentStyle={{ background: 'var(--background)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 11 }} />
                <Bar dataKey="count" fill="#ef4444" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Detected patterns */}
      {patterns.length > 0 ? (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase">Detected Patterns ({patterns.length})</h4>
          {patterns.map((pattern, i) => {
            const Icon = PATTERN_ICONS[pattern.type];
            return (
              <div key={i} className={cn('flex items-start gap-3 px-3 py-2.5 rounded-lg', SEVERITY_COLORS[pattern.severity])}>
                <Icon className="size-4 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold">{pattern.title}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{pattern.description}</div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-4 text-xs text-muted-foreground">
          {errorCount} errors found but no clear patterns detected yet. More data needed.
        </div>
      )}
    </div>
  );
}
