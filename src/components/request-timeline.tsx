import { cn } from '@/lib/utils';
import type { CapturedExchange } from '../../shared/types';

const STATUS_BAR_COLORS: Record<string, string> = {
  '2': 'bg-green-500', '3': 'bg-blue-500', '4': 'bg-yellow-500', '5': 'bg-red-500',
};

interface RequestTimelineProps {
  exchanges: CapturedExchange[];
  onSelect: (exchange: CapturedExchange) => void;
  selectedId?: string;
}

export function RequestTimeline({ exchanges, onSelect, selectedId }: RequestTimelineProps) {
  if (exchanges.length === 0) return null;

  const timestamps = exchanges.map((e) => new Date(e.timestamp).getTime());
  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps);
  const totalSpan = Math.max(maxTime - minTime, 1000);

  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between px-2 text-[10px] text-muted-foreground font-mono mb-2">
        <span>0ms</span>
        <span>{Math.round(totalSpan / 2)}ms</span>
        <span>{totalSpan}ms</span>
      </div>
      {exchanges.map((ex) => {
        const startOffset = ((new Date(ex.timestamp).getTime() - minTime) / totalSpan) * 100;
        const barWidth = ex.response ? Math.max((ex.response.duration / totalSpan) * 100, 0.5) : 1;
        const statusGroup = ex.response ? String(ex.response.statusCode)[0] : '0';
        return (
          <div key={ex.id} className={cn('flex items-center gap-2 h-7 px-2 cursor-pointer hover:bg-accent/50 rounded transition-colors', selectedId === ex.id && 'bg-accent')} onClick={() => onSelect(ex)}>
            <span className="text-[10px] font-mono text-muted-foreground w-14 shrink-0 truncate">{ex.request.method}</span>
            <span className="text-[10px] font-mono truncate w-32 shrink-0" title={ex.request.path}>{ex.request.path}</span>
            <div className="flex-1 relative h-4 bg-muted/30 rounded-sm overflow-hidden">
              <div className={cn('absolute top-0 h-full rounded-sm min-w-[2px] opacity-80', STATUS_BAR_COLORS[statusGroup] || 'bg-zinc-500')} style={{ left: `${startOffset}%`, width: `${barWidth}%` }} title={`${ex.response?.duration || 0}ms`} />
            </div>
            <span className="text-[10px] font-mono text-muted-foreground w-14 shrink-0 text-right">{ex.response ? `${ex.response.duration}ms` : '-'}</span>
          </div>
        );
      })}
    </div>
  );
}
