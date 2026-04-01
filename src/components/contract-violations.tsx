import { AlertTriangle, Check, Plus, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ContractViolation } from '@/lib/schema-learner';

const VIOLATION_ICONS = {
  missing_field: Minus,
  type_change: AlertTriangle,
  new_field: Plus,
};

const VIOLATION_COLORS = {
  missing_field: 'text-red-500 bg-red-500/10',
  type_change: 'text-yellow-500 bg-yellow-500/10',
  new_field: 'text-blue-500 bg-blue-500/10',
};

export function ContractViolationsView({ violations }: { violations: ContractViolation[] }) {
  if (violations.length === 0) {
    return (
      <div className="flex items-center gap-2 text-xs text-green-500 py-4 justify-center">
        <Check className="size-4" />
        No contract violations detected
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {violations.map((v, i) => {
        const Icon = VIOLATION_ICONS[v.type];
        return (
          <div key={i} className={cn('flex items-center gap-2 px-3 py-2 rounded-lg text-xs', VIOLATION_COLORS[v.type])}>
            <Icon className="size-3.5 shrink-0" />
            <div className="flex-1">
              <span className="font-mono font-medium">{v.field}</span>
              <span className="text-muted-foreground mx-1">-</span>
              {v.type === 'missing_field' && <span>Missing (expected {v.expected})</span>}
              {v.type === 'type_change' && <span>Type changed: {v.expected} → {v.actual}</span>}
              {v.type === 'new_field' && <span>New field ({v.actual})</span>}
            </div>
            <span className="font-mono text-muted-foreground">{v.method} {v.endpoint}</span>
          </div>
        );
      })}
    </div>
  );
}
