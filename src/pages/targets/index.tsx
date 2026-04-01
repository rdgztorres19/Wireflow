import { useEffect, useState } from 'react';
import { Target, Plus, Trash2, ToggleLeft, ToggleRight } from 'lucide-react';
import { ipcClient } from '@/lib/ipc-client';
import type { ApiTarget } from '../../../shared/types';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export default function TargetsPage() {
  const [targets, setTargets] = useState<ApiTarget[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [pattern, setPattern] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    loadTargets();
  }, []);

  const loadTargets = async () => {
    setTargets(await ipcClient.listTargets());
  };

  const handleAdd = async () => {
    if (!pattern.trim()) return;
    await ipcClient.addTarget({
      id: `target-${Date.now()}`,
      pattern: pattern.trim(),
      enabled: true,
      description: description.trim(),
    });
    setPattern('');
    setDescription('');
    setShowForm(false);
    toast.success('Target added');
    await loadTargets();
  };

  const handleToggle = async (target: ApiTarget) => {
    await ipcClient.updateTarget({ ...target, enabled: !target.enabled });
    await loadTargets();
  };

  const handleDelete = async (id: string) => {
    await ipcClient.deleteTarget(id);
    toast.success('Target removed');
    await loadTargets();
  };

  return (
    <div className="container-fluid space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">API Targets</h1>
          <p className="text-sm text-muted-foreground mt-1">Define which APIs to monitor. Use patterns like *.api.example.com or 192.168.1.100:8080</p>
        </div>
        <button
          className="cursor-pointer inline-flex items-center gap-2 h-8.5 px-3 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
          onClick={() => setShowForm(true)}
        >
          <Plus className="size-4" />
          Add Target
        </button>
      </div>

      {showForm && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
          <h3 className="text-base font-semibold">New API Target</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Pattern</label>
              <input
                className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                placeholder="*.api.example.com or localhost:3000"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Description</label>
              <input
                className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                placeholder="Production API"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              className="cursor-pointer inline-flex items-center gap-2 h-8.5 px-3 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
              onClick={handleAdd}
            >
              Add Target
            </button>
            <button
              className="cursor-pointer inline-flex items-center gap-2 h-8.5 px-3 rounded-md text-sm font-medium border border-input bg-background hover:bg-accent shadow-xs"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {targets.length === 0 && !showForm && (
          <div className="rounded-xl border border-border bg-card p-12 shadow-xs text-center">
            <Target className="size-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">No API targets configured</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Add targets to filter captured traffic to specific APIs</p>
          </div>
        )}

        {targets.map((target) => (
          <div key={target.id} className="rounded-xl border border-border bg-card p-4 shadow-xs flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                className="cursor-pointer text-muted-foreground hover:text-foreground"
                onClick={() => handleToggle(target)}
              >
                {target.enabled ? (
                  <ToggleRight className="size-6 text-green-500" />
                ) : (
                  <ToggleLeft className="size-6" />
                )}
              </button>
              <div>
                <div className={cn('font-mono text-sm font-medium', !target.enabled && 'opacity-50')}>
                  {target.pattern}
                </div>
                {target.description && (
                  <div className="text-xs text-muted-foreground">{target.description}</div>
                )}
              </div>
            </div>
            <button
              className="cursor-pointer size-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
              onClick={() => handleDelete(target.id)}
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
