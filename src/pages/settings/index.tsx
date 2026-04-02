import { useEffect, useState } from 'react';
import { Moon, Sun, Monitor, Shield, Heart, Play, Square } from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';
import { ipcClient } from '@/lib/ipc-client';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [healthSettings, setHealthSettings] = useState({ intervalSec: 30, enabled: false });

  useEffect(() => {
    ipcClient.getHealthSettings().then(setHealthSettings);
  }, []);

  const updateHealthSettings = async (updates: Partial<typeof healthSettings>) => {
    const newSettings = { ...healthSettings, ...updates };
    setHealthSettings(newSettings);
    await ipcClient.saveHealthSettings(newSettings);
  };

  return (
    <div className="container-fluid space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Configure application preferences</p>
      </div>

      {/* Appearance */}
      <div className="rounded-xl border border-border bg-card shadow-xs">
        <div className="flex items-center px-5 min-h-14 border-b border-border">
          <h3 className="text-base font-semibold">Appearance</h3>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-sm font-medium mb-3 block">Theme</label>
            <div className="flex gap-3">
              {[
                { value: 'light', label: 'Light', icon: Sun },
                { value: 'dark', label: 'Dark', icon: Moon },
                { value: 'system', label: 'System', icon: Monitor },
              ].map((opt) => (
                <button
                  key={opt.value}
                  className={cn(
                    'cursor-pointer flex items-center gap-2 px-4 py-2.5 rounded-lg border transition-colors text-sm',
                    theme === opt.value
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-input hover:bg-accent text-muted-foreground',
                  )}
                  onClick={() => setTheme(opt.value)}
                >
                  <opt.icon className="size-4" />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Health Monitor Settings */}
      <div className="rounded-xl border border-border bg-card shadow-xs">
        <div className="flex items-center gap-2 px-5 min-h-14 border-b border-border">
          <Heart className="size-4 text-green-500" />
          <h3 className="text-base font-semibold">Health Monitor</h3>
        </div>
        <div className="p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium">Enable Health Monitoring</div>
              <div className="text-xs text-muted-foreground mt-0.5">Periodically check API targets for availability</div>
            </div>
            <button
              onClick={() => updateHealthSettings({ enabled: !healthSettings.enabled })}
              className={cn('flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer',
                healthSettings.enabled ? 'bg-green-500/10 text-green-500' : 'bg-muted text-muted-foreground')}
            >
              {healthSettings.enabled ? <><Play className="size-3" /> Active</> : <><Square className="size-3" /> Inactive</>}
            </button>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Check Interval</label>
            <div className="flex gap-2">
              {[
                { value: 10, label: '10s' },
                { value: 15, label: '15s' },
                { value: 30, label: '30s' },
                { value: 60, label: '1m' },
                { value: 120, label: '2m' },
                { value: 300, label: '5m' },
                { value: 600, label: '10m' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  className={cn(
                    'cursor-pointer px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors',
                    healthSettings.intervalSec === opt.value
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-input hover:bg-accent text-muted-foreground',
                  )}
                  onClick={() => updateHealthSettings({ intervalSec: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* About */}
      <div className="rounded-xl border border-border bg-card shadow-xs">
        <div className="flex items-center px-5 min-h-14 border-b border-border">
          <h3 className="text-base font-semibold">About</h3>
        </div>
        <div className="p-5">
          <div className="flex items-center gap-3">
            <div className="size-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <Shield className="size-6 text-primary" />
            </div>
            <div>
              <div className="font-semibold">Wireflow</div>
              <div className="text-sm text-muted-foreground">Version 1.0.0</div>
              <div className="text-xs text-muted-foreground mt-0.5">
                Cross-platform HTTP traffic monitor with SSH support
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
