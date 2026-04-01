import { useState, useEffect } from 'react';
import { Shield, Menu } from 'lucide-react';
import { useLocation } from 'react-router';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { useScrollPosition } from '@/hooks/use-scroll-position';
import { SidebarMenu } from './sidebar-menu';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/capture': 'Capture',
  '/connections': 'Connections',
  '/targets': 'API Targets',
  '/sessions': 'Sessions',
  '/settings': 'Settings',
};

export function Header() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { pathname } = useLocation();
  const mobileMode = useIsMobile();
  const scrollPosition = useScrollPosition();
  const headerSticky: boolean = scrollPosition > 0;

  useEffect(() => {
    setIsSidebarOpen(false);
  }, [pathname]);

  return (
    <header
      className={cn(
        'header fixed top-0 z-10 end-0 flex items-stretch shrink-0 border-b border-transparent bg-background',
        headerSticky && 'border-b border-border',
      )}
      style={{ height: 'var(--header-height, 60px)', left: 0 }}
    >
      <div className="container-fluid flex justify-between items-stretch">
        <div className="flex items-center gap-2.5">
          <Link to="/" className="shrink-0 flex items-center gap-2">
            <Shield className="size-5 text-primary" />
            <span className="font-semibold">HTTP Observer</span>
          </Link>
          {mobileMode && (
            <button
              className="p-2 text-muted-foreground/70"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            >
              <Menu className="size-5" />
            </button>
          )}
        </div>

        {!mobileMode && (
          <div className="flex items-center">
            <h1 className="text-lg font-semibold text-foreground">
              {PAGE_TITLES[pathname] || 'HTTP Observer'}
            </h1>
          </div>
        )}
      </div>

      {isSidebarOpen && mobileMode && (
        <div className="absolute top-full left-0 right-0 bg-background border-b border-border p-4 shadow-lg">
          <SidebarMenu />
        </div>
      )}
    </header>
  );
}
