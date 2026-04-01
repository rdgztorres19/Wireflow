import { LayoutDashboard, Radio, Server, Target, History, Settings } from 'lucide-react';
import { MenuConfig } from '@/config/types';

export const MENU_SIDEBAR: MenuConfig = [
  {
    title: 'Dashboard',
    icon: LayoutDashboard,
    path: '/',
  },
  {
    title: 'Capture',
    icon: Radio,
    path: '/capture',
  },
  {
    title: 'Connections',
    icon: Server,
    path: '/connections',
  },
  {
    title: 'API Targets',
    icon: Target,
    path: '/targets',
  },
  {
    title: 'Sessions',
    icon: History,
    path: '/sessions',
  },
  { heading: 'System' },
  {
    title: 'Settings',
    icon: Settings,
    path: '/settings',
  },
];
