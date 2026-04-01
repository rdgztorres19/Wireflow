import { Moon, Sun, Monitor, Shield } from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();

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
              <div className="font-semibold">HTTP Observer</div>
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
