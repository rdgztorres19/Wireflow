import { create } from 'zustand';
import { normalizeEndpoint } from '@/lib/smart-grouping';
import type { CapturedExchange, MachineConnection } from '../../shared/types';

interface CaptureState {
  exchanges: CapturedExchange[];
  connections: MachineConnection[];
  isCapturing: boolean;
  capturingMachines: string[];
  errorCount: number;
  notificationsEnabled: boolean;
  notifyOn: '4xx' | '5xx' | 'both';
  soundEnabled: boolean;

  addExchange: (exchange: CapturedExchange) => void;
  updateExchange: (exchange: CapturedExchange) => void;
  clearExchanges: () => void;
  setConnections: (connections: MachineConnection[]) => void;
  setCapturing: (machineId: string, active: boolean) => void;
  toggleBookmark: (id: string) => void;
  setNotes: (id: string, notes: string) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setNotifyOn: (on: '4xx' | '5xx' | 'both') => void;
  setSoundEnabled: (enabled: boolean) => void;
  resetErrorCount: () => void;

  // Computed helpers
  getReqPerSec: () => number;
  getErrorRate: () => number;
  getStatusDistribution: () => Record<string, number>;
  getTopEndpoints: (limit: number) => Array<{ endpoint: string; count: number }>;
  getEndpointStats: () => Array<{
    endpoint: string;
    method: string;
    count: number;
    avgLatency: number;
    minLatency: number;
    maxLatency: number;
    p95Latency: number;
    errorRate: number;
    lastCalled: string;
  }>;
}

export const useCaptureStore = create<CaptureState>((set, get) => ({
  exchanges: [],
  connections: [],
  isCapturing: false,
  capturingMachines: [],
  errorCount: 0,
  notificationsEnabled: true,
  notifyOn: 'both',
  soundEnabled: true,

  addExchange: (exchange) => set((state) => {
    // Check if this is an update to an existing exchange (response arriving)
    if (exchange.response) {
      const existingIdx = state.exchanges.findIndex(
        (p) => p.request.fullUrl === exchange.request.fullUrl &&
          p.request.method === exchange.request.method &&
          p.request.sourcePort === exchange.request.sourcePort &&
          !p.response
      );
      if (existingIdx >= 0) {
        const updated = [...state.exchanges];
        updated[existingIdx] = exchange;
        const isError = exchange.response && exchange.response.statusCode >= 400;
        return {
          exchanges: updated,
          errorCount: isError ? state.errorCount + 1 : state.errorCount,
        };
      }
    }
    const isError = exchange.response && exchange.response.statusCode >= 400;
    return {
      exchanges: [...state.exchanges, exchange],
      errorCount: isError ? state.errorCount + 1 : state.errorCount,
    };
  }),

  updateExchange: (exchange) => set((state) => {
    const idx = state.exchanges.findIndex((e) => e.id === exchange.id);
    if (idx >= 0) {
      const updated = [...state.exchanges];
      updated[idx] = exchange;
      return { exchanges: updated };
    }
    return state;
  }),

  clearExchanges: () => set({ exchanges: [], errorCount: 0 }),

  setConnections: (connections) => set({ connections }),

  setCapturing: (machineId, active) => set((state) => {
    const machines = active
      ? [...state.capturingMachines, machineId]
      : state.capturingMachines.filter((id) => id !== machineId);
    return { capturingMachines: machines, isCapturing: machines.length > 0 };
  }),

  toggleBookmark: (id) => set((state) => {
    const idx = state.exchanges.findIndex((e) => e.id === id);
    if (idx >= 0) {
      const updated = [...state.exchanges];
      updated[idx] = { ...updated[idx], bookmarked: !updated[idx].bookmarked };
      return { exchanges: updated };
    }
    return state;
  }),

  setNotes: (id, notes) => set((state) => {
    const idx = state.exchanges.findIndex((e) => e.id === id);
    if (idx >= 0) {
      const updated = [...state.exchanges];
      updated[idx] = { ...updated[idx], notes };
      return { exchanges: updated };
    }
    return state;
  }),

  setNotificationsEnabled: (enabled) => set({ notificationsEnabled: enabled }),
  setNotifyOn: (on) => set({ notifyOn: on }),
  setSoundEnabled: (enabled) => set({ soundEnabled: enabled }),
  resetErrorCount: () => set({ errorCount: 0 }),

  getReqPerSec: () => {
    const { exchanges } = get();
    if (exchanges.length === 0) return 0;
    const now = Date.now();
    const recent = exchanges.filter((e) => now - new Date(e.timestamp).getTime() < 10000);
    return Math.round((recent.length / 10) * 10) / 10;
  },

  getErrorRate: () => {
    const { exchanges } = get();
    if (exchanges.length === 0) return 0;
    const withResponse = exchanges.filter((e) => e.response);
    if (withResponse.length === 0) return 0;
    const errors = withResponse.filter((e) => e.response!.statusCode >= 400);
    return Math.round((errors.length / withResponse.length) * 1000) / 10;
  },

  getStatusDistribution: () => {
    const { exchanges } = get();
    const dist: Record<string, number> = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
    for (const ex of exchanges) {
      if (!ex.response) continue;
      const group = `${Math.floor(ex.response.statusCode / 100)}xx`;
      dist[group] = (dist[group] || 0) + 1;
    }
    return dist;
  },

  getTopEndpoints: (limit) => {
    const { exchanges } = get();
    const counts = new Map<string, number>();
    for (const ex of exchanges) {
      const key = `${ex.request.method} ${normalizeEndpoint(ex.request.path)}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([endpoint, count]) => ({ endpoint, count }));
  },

  getEndpointStats: () => {
    const { exchanges } = get();
    const groups = new Map<string, CapturedExchange[]>();
    for (const ex of exchanges) {
      const key = `${ex.request.method} ${normalizeEndpoint(ex.request.path)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ex);
    }

    return [...groups.entries()].map(([key, exs]) => {
      const [method, ...pathParts] = key.split(' ');
      const withResponse = exs.filter((e) => e.response);
      const durations = withResponse.map((e) => e.response!.duration).sort((a, b) => a - b);
      const errors = withResponse.filter((e) => e.response!.statusCode >= 400);

      return {
        endpoint: pathParts.join(' '),
        method,
        count: exs.length,
        avgLatency: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0,
        minLatency: durations.length ? durations[0] : 0,
        maxLatency: durations.length ? durations[durations.length - 1] : 0,
        p95Latency: durations.length ? durations[Math.floor(durations.length * 0.95)] : 0,
        errorRate: withResponse.length ? Math.round((errors.length / withResponse.length) * 100) : 0,
        lastCalled: exs[exs.length - 1].timestamp,
      };
    }).sort((a, b) => b.count - a.count);
  },
}));
