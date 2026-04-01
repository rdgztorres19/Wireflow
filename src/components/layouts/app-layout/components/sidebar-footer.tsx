import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';

export function SidebarFooter() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="flex items-center justify-between shrink-0 ps-4 pe-3.5 h-14">
      <span className="text-xs text-muted-foreground">HTTP Observer v1.0</span>
      <button
        className="cursor-pointer size-8.5 rounded-md flex items-center justify-center text-muted-foreground hover:bg-background hover:text-primary transition-colors"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      >
        {theme === 'dark' ? (
          <Sun className="size-4.5" />
        ) : (
          <Moon className="size-4.5" />
        )}
      </button>
    </div>
  );
}
