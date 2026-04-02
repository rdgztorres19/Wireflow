import { Moon, Sun, Volume2, VolumeOff, Bell, BellOff } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useCaptureStore } from '@/hooks/use-capture-store';
import { cn } from '@/lib/utils';

export function SidebarFooter() {
  const { theme, setTheme } = useTheme();
  const notificationsEnabled = useCaptureStore((s) => s.notificationsEnabled);
  const setNotificationsEnabled = useCaptureStore((s) => s.setNotificationsEnabled);
  const soundEnabled = useCaptureStore((s) => s.soundEnabled);
  const setSoundEnabled = useCaptureStore((s) => s.setSoundEnabled);

  return (
    <div className="flex items-center justify-between shrink-0 ps-4 pe-2 h-14">
      <span className="text-xs text-muted-foreground">Wireflow v1.0</span>
      <div className="flex items-center gap-0.5">
        <button
          className={cn('cursor-pointer size-8 rounded-md flex items-center justify-center transition-colors',
            notificationsEnabled ? 'text-primary hover:bg-background' : 'text-muted-foreground/40 hover:bg-background hover:text-muted-foreground')}
          onClick={() => setNotificationsEnabled(!notificationsEnabled)}
          title={notificationsEnabled ? 'Notifications on — click to disable' : 'Notifications off — click to enable'}
        >
          {notificationsEnabled ? <Bell className="size-4" /> : <BellOff className="size-4" />}
        </button>
        <button
          className={cn('cursor-pointer size-8 rounded-md flex items-center justify-center transition-colors',
            soundEnabled ? 'text-primary hover:bg-background' : 'text-muted-foreground/40 hover:bg-background hover:text-muted-foreground')}
          onClick={() => setSoundEnabled(!soundEnabled)}
          title={soundEnabled ? 'Sound on — click to mute' : 'Sound off — click to unmute'}
        >
          {soundEnabled ? <Volume2 className="size-4" /> : <VolumeOff className="size-4" />}
        </button>
        <button
          className="cursor-pointer size-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-background hover:text-primary transition-colors"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </div>
    </div>
  );
}
