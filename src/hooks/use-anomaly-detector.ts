import { useEffect, useState, useRef } from 'react';
import { useCaptureStore } from './use-capture-store';
import { normalizeEndpoint } from '@/lib/smart-grouping';

export interface Anomaly {
  id: string;
  type: 'latency_spike' | 'error_burst' | 'new_error' | 'slow_endpoint';
  endpoint: string;
  method: string;
  message: string;
  severity: 'warning' | 'critical';
  timestamp: string;
  value: number;
  baseline: number;
}

interface EndpointBaseline {
  latencies: number[];
  avgLatency: number;
  errorCount: number;
  totalCount: number;
}

const MAX_BASELINE_SAMPLES = 100;
const LATENCY_SPIKE_THRESHOLD = 2.5; // 2.5x average = spike
const ERROR_BURST_THRESHOLD = 3; // 3 errors in a row = burst

export function useAnomalyDetector() {
  const exchanges = useCaptureStore((s) => s.exchanges);
  const [anomalies, setAnomalies] = useState<Anomaly[]>([]);
  const baselinesRef = useRef<Map<string, EndpointBaseline>>(new Map());
  const lastProcessedRef = useRef(0);

  useEffect(() => {
    // Process only new exchanges
    const newExchanges = exchanges.slice(lastProcessedRef.current);
    lastProcessedRef.current = exchanges.length;

    if (newExchanges.length === 0) return;

    const newAnomalies: Anomaly[] = [];
    const baselines = baselinesRef.current;

    for (const ex of newExchanges) {
      if (!ex.response) continue;

      const normalizedPath = normalizeEndpoint(ex.request.path);
      const key = `${ex.request.method} ${normalizedPath}`;

      // Get or create baseline
      if (!baselines.has(key)) {
        baselines.set(key, { latencies: [], avgLatency: 0, errorCount: 0, totalCount: 0 });
      }
      const baseline = baselines.get(key)!;
      baseline.totalCount++;

      // Track errors
      if (ex.response.statusCode >= 400) {
        baseline.errorCount++;

        // New error: endpoint was healthy, now errors
        if (baseline.errorCount === 1 && baseline.totalCount > 5) {
          newAnomalies.push({
            id: `anomaly-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'new_error',
            endpoint: normalizedPath,
            method: ex.request.method,
            message: `${ex.request.method} ${normalizedPath} started returning ${ex.response.statusCode}`,
            severity: ex.response.statusCode >= 500 ? 'critical' : 'warning',
            timestamp: ex.timestamp,
            value: ex.response.statusCode,
            baseline: 200,
          });
        }

        // Error burst: multiple consecutive errors
        const recentForEndpoint = exchanges
          .filter((e) => e.response && normalizeEndpoint(e.request.path) === normalizedPath && e.request.method === ex.request.method)
          .slice(-ERROR_BURST_THRESHOLD);
        if (recentForEndpoint.length >= ERROR_BURST_THRESHOLD && recentForEndpoint.every((e) => e.response!.statusCode >= 400)) {
          const alreadyReported = newAnomalies.some((a) => a.type === 'error_burst' && a.endpoint === normalizedPath);
          if (!alreadyReported) {
            newAnomalies.push({
              id: `anomaly-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'error_burst',
              endpoint: normalizedPath,
              method: ex.request.method,
              message: `${ex.request.method} ${normalizedPath}: ${ERROR_BURST_THRESHOLD} consecutive errors (${ex.response.statusCode})`,
              severity: 'critical',
              timestamp: ex.timestamp,
              value: ERROR_BURST_THRESHOLD,
              baseline: 0,
            });
          }
        }
      }

      // Track latency
      const duration = ex.response.duration;
      baseline.latencies.push(duration);
      if (baseline.latencies.length > MAX_BASELINE_SAMPLES) {
        baseline.latencies.shift();
      }
      baseline.avgLatency = baseline.latencies.reduce((a, b) => a + b, 0) / baseline.latencies.length;

      // Latency spike detection (only after we have enough samples)
      if (baseline.latencies.length >= 10 && duration > baseline.avgLatency * LATENCY_SPIKE_THRESHOLD) {
        newAnomalies.push({
          id: `anomaly-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'latency_spike',
          endpoint: normalizedPath,
          method: ex.request.method,
          message: `${ex.request.method} ${normalizedPath}: ${duration}ms (avg: ${Math.round(baseline.avgLatency)}ms, ${(duration / baseline.avgLatency).toFixed(1)}x slower)`,
          severity: duration > baseline.avgLatency * 5 ? 'critical' : 'warning',
          timestamp: ex.timestamp,
          value: duration,
          baseline: Math.round(baseline.avgLatency),
        });
      }

      // Slow endpoint: consistent high latency
      if (baseline.latencies.length >= 20) {
        const recentAvg = baseline.latencies.slice(-10).reduce((a, b) => a + b, 0) / 10;
        const olderAvg = baseline.latencies.slice(0, -10).reduce((a, b) => a + b, 0) / (baseline.latencies.length - 10);
        if (recentAvg > olderAvg * 2 && olderAvg > 0) {
          const alreadyReported = newAnomalies.some((a) => a.type === 'slow_endpoint' && a.endpoint === normalizedPath);
          if (!alreadyReported) {
            newAnomalies.push({
              id: `anomaly-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'slow_endpoint',
              endpoint: normalizedPath,
              method: ex.request.method,
              message: `${ex.request.method} ${normalizedPath} is degrading: ${Math.round(recentAvg)}ms (was ${Math.round(olderAvg)}ms)`,
              severity: 'warning',
              timestamp: ex.timestamp,
              value: Math.round(recentAvg),
              baseline: Math.round(olderAvg),
            });
          }
        }
      }
    }

    if (newAnomalies.length > 0) {
      setAnomalies((prev) => [...prev, ...newAnomalies].slice(-100)); // Keep last 100
    }
  }, [exchanges]);

  return { anomalies, clearAnomalies: () => setAnomalies([]) };
}
