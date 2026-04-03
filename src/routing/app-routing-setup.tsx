import { lazy, Suspense } from 'react';
import { Route, Routes, Navigate } from 'react-router';
import { AppLayout } from '@/components/layouts/app-layout';
import { Loader2 } from 'lucide-react';

import DashboardPage from '@/pages/dashboard';
const CapturePage = lazy(() => import('@/pages/capture'));
const ConnectionsPage = lazy(() => import('@/pages/connections'));
const TargetsPage = lazy(() => import('@/pages/targets'));
const SessionsPage = lazy(() => import('@/pages/sessions'));
const SettingsPage = lazy(() => import('@/pages/settings'));
const HealthMonitorPage = lazy(() => import('@/pages/health-monitor'));
const ApiTesterPage = lazy(() => import('@/pages/api-tester'));
const McpExplorerPage = lazy(() => import('@/pages/mcp-explorer'));

function PageLoader() {
  return (
    <div className="flex items-center justify-center h-48">
      <Loader2 className="size-6 animate-spin text-primary" />
    </div>
  );
}

export function AppRoutingSetup() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/capture" element={<Suspense fallback={<PageLoader />}><CapturePage /></Suspense>} />
        <Route path="/connections" element={<Suspense fallback={<PageLoader />}><ConnectionsPage /></Suspense>} />
        <Route path="/targets" element={<Suspense fallback={<PageLoader />}><TargetsPage /></Suspense>} />
        <Route path="/sessions" element={<Suspense fallback={<PageLoader />}><SessionsPage /></Suspense>} />
        <Route path="/health-monitor" element={<Suspense fallback={<PageLoader />}><HealthMonitorPage /></Suspense>} />
        <Route path="/api-tester" element={<Suspense fallback={<PageLoader />}><ApiTesterPage /></Suspense>} />
        <Route path="/mcp-explorer" element={<Suspense fallback={<PageLoader />}><McpExplorerPage /></Suspense>} />
        <Route path="/settings" element={<Suspense fallback={<PageLoader />}><SettingsPage /></Suspense>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
