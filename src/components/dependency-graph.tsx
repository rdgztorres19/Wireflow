import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import type { CapturedExchange } from '../../shared/types';

interface ServiceNode {
  id: string;
  name: string;
  requestCount: number;
  errorCount: number;
  avgLatency: number;
  dependsOn: Set<string>;
  dependedBy: Set<string>;
}

export function DependencyGraph({ exchanges, onSelectService }: { exchanges: CapturedExchange[]; onSelectService?: (service: string) => void }) {
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [simulateDown, setSimulateDown] = useState<string | null>(null);

  const { services, edges } = useMemo(() => {
    const serviceMap = new Map<string, ServiceNode>();
    const edgeSet = new Set<string>();

    for (const ex of exchanges) {
      const source = ex.sourceProcess?.name || ex.request.sourceIp;
      const target = ex.request.host || `${ex.request.destIp}:${ex.request.destPort}`;
      const isError = ex.response && ex.response.statusCode >= 400;

      // Source service
      if (!serviceMap.has(source)) {
        serviceMap.set(source, { id: source, name: source, requestCount: 0, errorCount: 0, avgLatency: 0, dependsOn: new Set(), dependedBy: new Set() });
      }
      const srcNode = serviceMap.get(source)!;
      srcNode.requestCount++;
      if (isError) srcNode.errorCount++;
      srcNode.dependsOn.add(target);

      // Target service
      if (!serviceMap.has(target)) {
        serviceMap.set(target, { id: target, name: target, requestCount: 0, errorCount: 0, avgLatency: 0, dependsOn: new Set(), dependedBy: new Set() });
      }
      const tgtNode = serviceMap.get(target)!;
      tgtNode.requestCount++;
      if (ex.response) {
        tgtNode.avgLatency = (tgtNode.avgLatency * (tgtNode.requestCount - 1) + ex.response.duration) / tgtNode.requestCount;
      }
      tgtNode.dependedBy.add(source);

      edgeSet.add(`${source}|${target}`);
    }

    return { services: [...serviceMap.values()], edges: [...edgeSet] };
  }, [exchanges]);

  // Calculate affected services if one goes down
  const affectedServices = useMemo(() => {
    if (!simulateDown) return new Set<string>();
    const affected = new Set<string>();
    const queue = [simulateDown];
    while (queue.length > 0) {
      const current = queue.shift()!;
      affected.add(current);
      // Find all services that depend on current
      for (const svc of services) {
        if (svc.dependsOn.has(current) && !affected.has(svc.id)) {
          queue.push(svc.id);
        }
      }
    }
    return affected;
  }, [simulateDown, services]);

  if (services.length === 0) {
    return <div className="text-center py-8 text-xs text-muted-foreground">No service data yet</div>;
  }

  const handleClick = (id: string) => {
    setSelectedService(id === selectedService ? null : id);
    onSelectService?.(id);
  };

  const selectedNode = services.find((s) => s.id === selectedService);

  return (
    <div className="space-y-4">
      {/* Simulate button */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground">Simulate failure:</span>
        {services.map((svc) => (
          <button
            key={svc.id}
            className={cn('cursor-pointer text-[10px] px-2 py-1 rounded border transition-colors',
              simulateDown === svc.id ? 'bg-red-500/10 border-red-500/30 text-red-500' : 'border-border text-muted-foreground hover:bg-accent'
            )}
            onClick={() => setSimulateDown(simulateDown === svc.id ? null : svc.id)}
          >
            {svc.name}
          </button>
        ))}
        {simulateDown && (
          <span className="text-[10px] text-red-500 font-medium ml-2">
            {affectedServices.size - 1} services affected
          </span>
        )}
      </div>

      {/* Service cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {services.map((svc) => {
          const isDown = simulateDown === svc.id;
          const isAffected = affectedServices.has(svc.id) && !isDown;
          const errorRate = svc.requestCount > 0 ? Math.round((svc.errorCount / svc.requestCount) * 100) : 0;

          return (
            <div
              key={svc.id}
              className={cn(
                'rounded-lg border p-3 cursor-pointer transition-all',
                isDown && 'border-red-500 bg-red-500/10 ring-2 ring-red-500/30',
                isAffected && 'border-orange-500/50 bg-orange-500/5',
                !isDown && !isAffected && selectedService === svc.id && 'border-blue-500 bg-blue-500/5',
                !isDown && !isAffected && selectedService !== svc.id && 'border-border hover:bg-accent/50',
              )}
              onClick={() => handleClick(svc.id)}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium truncate">{svc.name}</span>
                {isDown && <span className="text-[9px] font-bold text-red-500">DOWN</span>}
                {isAffected && <span className="text-[9px] font-bold text-orange-500">AFFECTED</span>}
              </div>
              <div className="flex gap-3 text-[10px] text-muted-foreground">
                <span>{svc.requestCount} reqs</span>
                {errorRate > 0 && <span className="text-red-500">{errorRate}% err</span>}
                <span>{Math.round(svc.avgLatency)}ms</span>
              </div>
              <div className="flex gap-2 mt-1 text-[9px] text-muted-foreground">
                <span>depends: {svc.dependsOn.size}</span>
                <span>used by: {svc.dependedBy.size}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected service details */}
      {selectedNode && (
        <div className="rounded-lg border border-border p-4 text-xs space-y-2">
          <h4 className="font-semibold">{selectedNode.name}</h4>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-muted-foreground mb-1">Depends on ({selectedNode.dependsOn.size}):</div>
              {[...selectedNode.dependsOn].map((dep) => (
                <div key={dep} className="font-mono text-blue-500">{dep}</div>
              ))}
              {selectedNode.dependsOn.size === 0 && <div className="text-muted-foreground/50">None</div>}
            </div>
            <div>
              <div className="text-muted-foreground mb-1">Used by ({selectedNode.dependedBy.size}):</div>
              {[...selectedNode.dependedBy].map((dep) => (
                <div key={dep} className="font-mono text-green-500">{dep}</div>
              ))}
              {selectedNode.dependedBy.size === 0 && <div className="text-muted-foreground/50">None (leaf service)</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
