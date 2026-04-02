import { useEffect, useState, useCallback, type ReactNode } from 'react';
import { Activity, Server, AlertTriangle, ArrowUpRight, Radio, Zap, Heart, Gauge, FileWarning, GitBranch, Bug, Maximize2, X } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar } from 'recharts';
import { cn } from '@/lib/utils';
import { useCaptureStore } from '@/hooks/use-capture-store';
import { useAnomalyDetector, type Anomaly } from '@/hooks/use-anomaly-detector';
import { ipcClient } from '@/lib/ipc-client';
import { FlowMap } from '@/components/flow-map';
import { HealthDashboard } from '@/components/health-dashboard';
import { RateLimitMonitor } from '@/components/rate-limit-monitor';
import { PayloadAnalyzer } from '@/components/payload-analyzer';
import { ErrorPatterns } from '@/components/error-patterns';
import { DependencyGraph } from '@/components/dependency-graph';

const STATUS_CHART_COLORS: Record<string, string> = { '2xx': '#22c55e', '3xx': '#3b82f6', '4xx': '#eab308', '5xx': '#ef4444' };
const METHOD_COLORS: Record<string, string> = {
  GET: 'text-green-500', POST: 'text-blue-500', PUT: 'text-orange-500', DELETE: 'text-red-500', PATCH: 'text-purple-500',
};

export default function DashboardPage() {
  const exchanges = useCaptureStore((s) => s.exchanges);
  const isCapturing = useCaptureStore((s) => s.isCapturing);
  const getReqPerSec = useCaptureStore((s) => s.getReqPerSec);
  const getErrorRate = useCaptureStore((s) => s.getErrorRate);
  const getStatusDistribution = useCaptureStore((s) => s.getStatusDistribution);
  const getTopEndpoints = useCaptureStore((s) => s.getTopEndpoints);
  const setConnections = useCaptureStore((s) => s.setConnections);

  const [rpsHistory, setRpsHistory] = useState<Array<{ time: string; rps: number }>>([]);
  const [connectionCount, setConnectionCount] = useState(0);

  // Load connections
  useEffect(() => {
    ipcClient.listConnections().then((conns) => {
      setConnections(conns);
      setConnectionCount(conns.length);
    });
  }, [setConnections]);

  // Update RPS history every second
  useEffect(() => {
    const timer = setInterval(() => {
      const rps = getReqPerSec();
      setRpsHistory((prev) => {
        const next = [...prev, { time: new Date().toLocaleTimeString(), rps }];
        return next.slice(-60); // Keep last 60 data points
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [getReqPerSec]);

  const { anomalies } = useAnomalyDetector();
  const errorRate = getErrorRate();
  const statusDist = getStatusDistribution();
  const topEndpoints = getTopEndpoints(5);
  const recentExchanges = exchanges.slice(-10).reverse();

  const pieData = Object.entries(statusDist)
    .filter(([, count]) => count > 0)
    .map(([name, value]) => ({ name, value }));

  return (
    <div className="container-fluid space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {isCapturing ? 'Monitoring HTTP traffic in real-time' : 'Monitor HTTP traffic across your machines'}
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Requests" value={String(exchanges.length)} subtitle={isCapturing ? 'Capturing...' : 'Start a capture'} icon={Activity} color="text-blue-500" />
        <StatCard title="Connections" value={String(connectionCount)} subtitle="Configured machines" icon={Server} color="text-green-500" />
        <StatCard title="Error Rate" value={`${errorRate}%`} subtitle={errorRate > 0 ? 'Errors detected' : 'No errors'} icon={AlertTriangle} color={errorRate > 5 ? 'text-red-500' : 'text-yellow-500'} />
        <StatCard title="Req/sec" value={String(getReqPerSec())} subtitle="Last 10 seconds" icon={ArrowUpRight} color="text-purple-500" />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* RPS Line Chart */}
        <div className="lg:col-span-2">
          <ExpandableCard title="Requests / Second">
            <div className="p-4 h-[200px]">
              {rpsHistory.length > 2 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rpsHistory}>
                    <XAxis dataKey="time" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 10 }} width={30} />
                    <Tooltip contentStyle={{ background: 'var(--background)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                    <Line type="monotone" dataKey="rps" stroke="#3b82f6" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-muted-foreground">Waiting for data...</div>
              )}
            </div>
          </ExpandableCard>
        </div>

        {/* Status Distribution Pie */}
        <ExpandableCard title="Status Codes">
          <div className="p-4 h-[200px]">
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={40} outerRadius={70} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
                    {pieData.map((entry) => (<Cell key={entry.name} fill={STATUS_CHART_COLORS[entry.name] || '#71717a'} />))}
                  </Pie>
                  <Tooltip contentStyle={{ background: 'var(--background)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-full text-sm text-muted-foreground">No responses yet</div>
            )}
          </div>
        </ExpandableCard>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Top Endpoints */}
        <ExpandableCard title="Top Endpoints">
          <div className="p-4 h-[200px]">
            {topEndpoints.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topEndpoints} layout="vertical">
                  <XAxis type="number" tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="endpoint" tick={{ fontSize: 10 }} width={120} />
                  <Tooltip contentStyle={{ background: 'var(--background)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                  <Bar dataKey="count" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-full text-sm text-muted-foreground">No data yet</div>
            )}
          </div>
        </ExpandableCard>

        {/* Recent Requests */}
        <ExpandableCard title="Recent Requests">
          <div className="p-2">
            {recentExchanges.length > 0 ? (
              <div className="space-y-0.5">
                {recentExchanges.map((ex) => (
                  <div key={ex.id} className="flex items-center gap-2 px-3 py-1.5 rounded text-xs">
                    <span className={cn('font-bold font-mono w-10', METHOD_COLORS[ex.request.method] || 'text-zinc-500')}>{ex.request.method}</span>
                    <span className="font-mono truncate flex-1 text-muted-foreground" title={ex.request.path}>{ex.request.path}</span>
                    {ex.response && <span className={cn('font-mono font-bold', ex.response.statusCode >= 400 ? 'text-red-500' : 'text-green-500')}>{ex.response.statusCode}</span>}
                    {ex.response && <span className="font-mono text-muted-foreground w-12 text-right">{ex.response.duration}ms</span>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Radio className="size-6 text-muted-foreground/20 mb-2" />
                <p className="text-xs text-muted-foreground">No requests yet</p>
              </div>
            )}
          </div>
        </ExpandableCard>

        {/* Flow Map */}
        <ExpandableCard title="Request Flow">
          <div className="p-2 h-[200px] overflow-auto">
            <FlowMap exchanges={exchanges} />
          </div>
        </ExpandableCard>
      </div>

      {/* Anomalies */}
      {anomalies.length > 0 && (
        <ExpandableCard title={`Anomalies (${anomalies.length})`} icon={Zap} iconColor="text-red-500">
          <div className="p-3 space-y-1 max-h-[200px] overflow-y-auto">
            {anomalies.slice(-20).reverse().map((a) => (
              <div key={a.id} className={cn('flex items-center gap-2 px-3 py-2 rounded-lg text-xs', a.severity === 'critical' ? 'bg-red-500/5' : 'bg-yellow-500/5')}>
                <span className={cn('size-2 rounded-full shrink-0', a.severity === 'critical' ? 'bg-red-500' : 'bg-yellow-500')} />
                <span className="flex-1 font-mono">{a.message}</span>
                <span className="text-muted-foreground shrink-0">{new Date(a.timestamp).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </ExpandableCard>
      )}

      {/* Endpoint Health */}
      {exchanges.length > 0 && (
        <ExpandableCard title="Endpoint Health" icon={Heart} iconColor="text-green-500">
          <div className="p-4">
            <HealthDashboard exchanges={exchanges} />
          </div>
        </ExpandableCard>
      )}

      {/* Error Patterns + Rate Limits + Payload row */}
      {exchanges.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <ExpandableCard title="Error Patterns" icon={Bug} iconColor="text-red-500">
            <div className="p-4 max-h-[300px] overflow-y-auto">
              <ErrorPatterns exchanges={exchanges} />
            </div>
          </ExpandableCard>

          <ExpandableCard title="Rate Limits" icon={Gauge} iconColor="text-yellow-500">
            <div className="p-4 max-h-[300px] overflow-y-auto">
              <RateLimitMonitor exchanges={exchanges} />
            </div>
          </ExpandableCard>

          <ExpandableCard title="Payload Analysis" icon={FileWarning} iconColor="text-orange-500">
            <div className="p-4 max-h-[300px] overflow-y-auto">
              <PayloadAnalyzer exchanges={exchanges} />
            </div>
          </ExpandableCard>
        </div>
      )}

      {/* Dependency Graph */}
      {exchanges.length > 0 && (
        <ExpandableCard title="Service Dependencies" icon={GitBranch} iconColor="text-blue-500" expandedHeight="h-[80vh]">
          <div className="p-4">
            <DependencyGraph exchanges={exchanges} />
          </div>
        </ExpandableCard>
      )}
    </div>
  );
}

function StatCard({ title, value, subtitle, icon: Icon, color }: { title: string; value: string; subtitle: string; icon: React.ElementType; color: string }) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-xs">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-muted-foreground">{title}</span>
        <Icon className={cn('size-4', color)} />
      </div>
      <div className="text-2xl font-bold">{value}</div>
      <span className="text-xs text-muted-foreground mt-1">{subtitle}</span>
    </div>
  );
}

function ExpandableCard({ title, icon: Icon, iconColor, children, expandedHeight = 'h-[70vh]' }: { title: string; icon?: React.ElementType; iconColor?: string; children: ReactNode; expandedHeight?: string }) {
  const [expanded, setExpanded] = useState(false);

  const handleClose = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded(false);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [expanded]);

  return (
    <>
      <div className="rounded-xl border border-border bg-card shadow-xs">
        <div className="flex items-center px-5 min-h-14 border-b border-border">
          {Icon && <Icon className={cn('size-4 mr-2', iconColor)} />}
          <h3 className="text-base font-semibold flex-1">{title}</h3>
          <button onClick={() => setExpanded(true)} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Expand">
            <Maximize2 className="size-4" />
          </button>
        </div>
        {children}
      </div>

      {expanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={handleClose}>
          <div className={cn('w-[90vw] max-w-6xl rounded-xl border border-border bg-card shadow-xl flex flex-col', expandedHeight)} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center px-5 min-h-14 border-b border-border shrink-0">
              {Icon && <Icon className={cn('size-4 mr-2', iconColor)} />}
              <h3 className="text-base font-semibold flex-1">{title}</h3>
              <button onClick={handleClose} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Close">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 p-4 overflow-auto">
              {children}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
