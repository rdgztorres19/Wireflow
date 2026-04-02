import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { MachineConnection, ApiTarget, CaptureSession, CapturedExchange, SavedFilter, HealthCheckTarget, HealthCheckResult, HealthCheckSummary, AppSettings } from '../../../shared/types';

class StorageService {
  private basePath: string;
  private db: Database.Database;

  constructor() {
    this.basePath = path.join(app.getPath('userData'), 'wireflow-data');
    if (!fs.existsSync(this.basePath)) {
      fs.mkdirSync(this.basePath, { recursive: true });
    }

    this.db = new Database(path.join(this.basePath, 'wireflow.db'));
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.initTables();
  }

  private initTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS exchanges (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        timestamp TEXT NOT NULL,
        method TEXT NOT NULL,
        url TEXT NOT NULL,
        full_url TEXT NOT NULL,
        path TEXT NOT NULL,
        host TEXT,
        source_ip TEXT,
        source_port INTEGER,
        dest_ip TEXT,
        dest_port INTEGER,
        protocol TEXT,
        request_headers TEXT,
        request_body TEXT,
        request_content_type TEXT,
        request_content_length INTEGER,
        query_params TEXT,
        response_status INTEGER,
        response_status_text TEXT,
        response_headers TEXT,
        response_body TEXT,
        response_content_type TEXT,
        response_content_length INTEGER,
        response_duration INTEGER,
        machine_id TEXT,
        machine_name TEXT,
        bookmarked INTEGER DEFAULT 0,
        notes TEXT,
        source_process_name TEXT,
        source_process_pid INTEGER,
        source_process_cmdline TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_exchanges_session ON exchanges(session_id);
      CREATE INDEX IF NOT EXISTS idx_exchanges_timestamp ON exchanges(timestamp);
      CREATE INDEX IF NOT EXISTS idx_exchanges_path ON exchanges(path);
      CREATE INDEX IF NOT EXISTS idx_exchanges_method ON exchanges(method);
      CREATE INDEX IF NOT EXISTS idx_exchanges_status ON exchanges(response_status);

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT,
        machine_id TEXT,
        machine_name TEXT,
        exchange_count INTEGER DEFAULT 0,
        targets TEXT
      );

      CREATE TABLE IF NOT EXISTS baselines (
        endpoint_key TEXT PRIMARY KEY,
        avg_latency REAL,
        latencies TEXT,
        error_count INTEGER DEFAULT 0,
        total_count INTEGER DEFAULT 0,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS schemas (
        endpoint_key TEXT PRIMARY KEY,
        schema_data TEXT,
        seen_count INTEGER DEFAULT 0,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS anomalies (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        endpoint TEXT,
        method TEXT,
        message TEXT,
        severity TEXT,
        timestamp TEXT,
        value REAL,
        baseline REAL
      );

      CREATE TABLE IF NOT EXISTS health_targets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        method TEXT DEFAULT 'GET',
        expected_status INTEGER,
        timeout_ms INTEGER DEFAULT 5000,
        enabled INTEGER DEFAULT 1,
        machine_id TEXT
      );

      CREATE TABLE IF NOT EXISTS health_results (
        id TEXT PRIMARY KEY,
        target_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        status TEXT NOT NULL,
        status_code INTEGER,
        response_time_ms INTEGER,
        error TEXT,
        FOREIGN KEY (target_id) REFERENCES health_targets(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_health_results_target ON health_results(target_id);
      CREATE INDEX IF NOT EXISTS idx_health_results_timestamp ON health_results(timestamp);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );
    `);
  }

  // ─── JSON Config (lightweight, stays as JSON) ─────────
  private readJson<T>(filename: string, fallback: T): T {
    const filePath = path.join(this.basePath, filename);
    try {
      if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch { /* ignore */ }
    return fallback;
  }

  private writeJson(filename: string, data: unknown): void {
    fs.writeFileSync(path.join(this.basePath, filename), JSON.stringify(data, null, 2), 'utf-8');
  }

  // ─── Connections (JSON) ────────────────────────────────
  getConnections(): MachineConnection[] { return this.readJson('connections.json', []); }
  saveConnections(connections: MachineConnection[]): void { this.writeJson('connections.json', connections); }

  // ─── Targets (JSON) ────────────────────────────────────
  getTargets(): ApiTarget[] { return this.readJson('targets.json', []); }
  addTarget(target: ApiTarget): ApiTarget { const t = this.getTargets(); t.push(target); this.writeJson('targets.json', t); return target; }
  updateTarget(target: ApiTarget): ApiTarget { const t = this.getTargets(); const i = t.findIndex((x) => x.id === target.id); if (i >= 0) t[i] = target; this.writeJson('targets.json', t); return target; }
  deleteTarget(id: string): void { this.writeJson('targets.json', this.getTargets().filter((t) => t.id !== id)); }

  // ─── Filters (JSON) ────────────────────────────────────
  getFilters(): SavedFilter[] { return this.readJson('filters.json', []); }
  saveFilter(filter: SavedFilter): void { const f = this.getFilters(); const i = f.findIndex((x) => x.id === filter.id); if (i >= 0) f[i] = filter; else f.push(filter); this.writeJson('filters.json', f); }
  deleteFilter(id: string): void { this.writeJson('filters.json', this.getFilters().filter((f) => f.id !== id)); }

  // ─── Exchanges (SQLite) ────────────────────────────────
  private get insertExchangeStmt() {
    return this.db.prepare(`
    INSERT OR REPLACE INTO exchanges (
      id, session_id, timestamp, method, url, full_url, path, host,
      source_ip, source_port, dest_ip, dest_port, protocol,
      request_headers, request_body, request_content_type, request_content_length, query_params,
      response_status, response_status_text, response_headers, response_body,
      response_content_type, response_content_length, response_duration,
      machine_id, machine_name, bookmarked, notes,
      source_process_name, source_process_pid, source_process_cmdline
    ) VALUES (
      @id, @session_id, @timestamp, @method, @url, @full_url, @path, @host,
      @source_ip, @source_port, @dest_ip, @dest_port, @protocol,
      @request_headers, @request_body, @request_content_type, @request_content_length, @query_params,
      @response_status, @response_status_text, @response_headers, @response_body,
      @response_content_type, @response_content_length, @response_duration,
      @machine_id, @machine_name, @bookmarked, @notes,
      @source_process_name, @source_process_pid, @source_process_cmdline
    )
  `);
  }

  insertExchange(exchange: CapturedExchange, sessionId?: string): void {
    this.insertExchangeStmt.run({
      id: exchange.id,
      session_id: sessionId || null,
      timestamp: exchange.timestamp,
      method: exchange.request.method,
      url: exchange.request.url,
      full_url: exchange.request.fullUrl,
      path: exchange.request.path,
      host: exchange.request.host || null,
      source_ip: exchange.request.sourceIp,
      source_port: exchange.request.sourcePort,
      dest_ip: exchange.request.destIp,
      dest_port: exchange.request.destPort,
      protocol: exchange.request.protocol,
      request_headers: JSON.stringify(exchange.request.headers),
      request_body: exchange.request.body || null,
      request_content_type: exchange.request.contentType || null,
      request_content_length: exchange.request.contentLength || null,
      query_params: JSON.stringify(exchange.request.queryParams),
      response_status: exchange.response?.statusCode || null,
      response_status_text: exchange.response?.statusText || null,
      response_headers: exchange.response ? JSON.stringify(exchange.response.headers) : null,
      response_body: exchange.response?.body || null,
      response_content_type: exchange.response?.contentType || null,
      response_content_length: exchange.response?.contentLength || null,
      response_duration: exchange.response?.duration || null,
      machine_id: exchange.machineId,
      machine_name: exchange.machineName,
      bookmarked: exchange.bookmarked ? 1 : 0,
      notes: exchange.notes || null,
      source_process_name: exchange.sourceProcess?.name || null,
      source_process_pid: exchange.sourceProcess?.pid || null,
      source_process_cmdline: exchange.sourceProcess?.cmdline || null,
    });
  }

  insertExchangesBatch(exchanges: CapturedExchange[], sessionId: string): void {
    const insertMany = this.db.transaction((exs: CapturedExchange[]) => {
      for (const ex of exs) this.insertExchange(ex, sessionId);
    });
    insertMany(exchanges);
  }

  private rowToExchange(row: any): CapturedExchange {
    return {
      id: row.id,
      timestamp: row.timestamp,
      machineId: row.machine_id,
      machineName: row.machine_name,
      bookmarked: row.bookmarked === 1,
      notes: row.notes || undefined,
      request: {
        method: row.method,
        url: row.url,
        fullUrl: row.full_url,
        path: row.path,
        host: row.host || '',
        sourceIp: row.source_ip,
        sourcePort: row.source_port,
        destIp: row.dest_ip,
        destPort: row.dest_port,
        protocol: row.protocol,
        headers: JSON.parse(row.request_headers || '{}'),
        body: row.request_body || undefined,
        contentType: row.request_content_type || undefined,
        contentLength: row.request_content_length || undefined,
        queryParams: JSON.parse(row.query_params || '{}'),
      },
      response: row.response_status ? {
        statusCode: row.response_status,
        statusText: row.response_status_text || '',
        headers: JSON.parse(row.response_headers || '{}'),
        body: row.response_body || undefined,
        contentType: row.response_content_type || undefined,
        contentLength: row.response_content_length || undefined,
        duration: row.response_duration || 0,
      } : undefined,
      sourceProcess: row.source_process_name ? {
        name: row.source_process_name,
        pid: row.source_process_pid,
        cmdline: row.source_process_cmdline || undefined,
      } : undefined,
    };
  }

  queryExchanges(opts?: { sessionId?: string; method?: string; status?: number; pathLike?: string; limit?: number; offset?: number }): CapturedExchange[] {
    let sql = 'SELECT * FROM exchanges WHERE 1=1';
    const params: any = {};

    if (opts?.sessionId) { sql += ' AND session_id = @sessionId'; params.sessionId = opts.sessionId; }
    if (opts?.method) { sql += ' AND method = @method'; params.method = opts.method; }
    if (opts?.status) { sql += ' AND response_status = @status'; params.status = opts.status; }
    if (opts?.pathLike) { sql += ' AND path LIKE @pathLike'; params.pathLike = `%${opts.pathLike}%`; }

    sql += ' ORDER BY timestamp ASC';
    if (opts?.limit) { sql += ' LIMIT @limit'; params.limit = opts.limit; }
    if (opts?.offset) { sql += ' OFFSET @offset'; params.offset = opts.offset; }

    return this.db.prepare(sql).all(params).map((r: any) => this.rowToExchange(r));
  }

  // ─── Sessions (SQLite) ─────────────────────────────────
  getSessions(): CaptureSession[] {
    return this.db.prepare('SELECT * FROM sessions ORDER BY start_time DESC').all().map((r: any) => ({
      id: r.id, name: r.name, startTime: r.start_time, endTime: r.end_time,
      machineId: r.machine_id, machineName: r.machine_name,
      exchangeCount: r.exchange_count, targets: JSON.parse(r.targets || '[]'),
    }));
  }

  saveSession(session: CaptureSession, exchanges: CapturedExchange[]): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO sessions (id, name, start_time, end_time, machine_id, machine_name, exchange_count, targets)
      VALUES (@id, @name, @startTime, @endTime, @machineId, @machineName, @exchangeCount, @targets)
    `).run({
      id: session.id, name: session.name, startTime: session.startTime, endTime: session.endTime || null,
      machineId: session.machineId, machineName: session.machineName,
      exchangeCount: session.exchangeCount, targets: JSON.stringify(session.targets),
    });
    this.insertExchangesBatch(exchanges, session.id);
  }

  loadSession(id: string): CapturedExchange[] {
    return this.queryExchanges({ sessionId: id });
  }

  deleteSession(id: string): void {
    this.db.prepare('DELETE FROM exchanges WHERE session_id = ?').run(id);
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  }

  exportSession(id: string, format: 'json' | 'har' | 'csv'): string {
    const exchanges = this.loadSession(id);

    if (format === 'json') return JSON.stringify(exchanges, null, 2);

    if (format === 'har') {
      return JSON.stringify({
        log: {
          version: '1.2',
          creator: { name: 'Wireflow', version: '1.0.0' },
          entries: exchanges.map((ex) => ({
            startedDateTime: ex.timestamp,
            time: ex.response?.duration ?? 0,
            request: {
              method: ex.request.method, url: ex.request.fullUrl, httpVersion: ex.request.protocol,
              headers: Object.entries(ex.request.headers).map(([name, value]) => ({ name, value })),
              queryString: Object.entries(ex.request.queryParams).map(([name, value]) => ({ name, value })),
              bodySize: ex.request.contentLength ?? -1,
              postData: ex.request.body ? { mimeType: ex.request.contentType ?? '', text: ex.request.body } : undefined,
            },
            response: ex.response ? {
              status: ex.response.statusCode, statusText: ex.response.statusText, httpVersion: ex.request.protocol,
              headers: Object.entries(ex.response.headers).map(([name, value]) => ({ name, value })),
              content: { size: ex.response.contentLength ?? 0, mimeType: ex.response.contentType ?? '', text: ex.response.body ?? '' },
              bodySize: ex.response.contentLength ?? -1,
            } : { status: 0, statusText: '', httpVersion: '', headers: [], content: { size: 0, mimeType: '' }, bodySize: -1 },
            cache: {},
            timings: { send: 0, wait: ex.response?.duration ?? 0, receive: 0 },
          })),
        },
      }, null, 2);
    }

    // CSV
    const header = 'Timestamp,Method,URL,Status,Source IP,Source Port,Dest IP,Dest Port,Duration,Content-Type,Size\n';
    const rows = exchanges.map((ex) =>
      `${ex.timestamp},${ex.request.method},"${ex.request.fullUrl}",${ex.response?.statusCode ?? ''},${ex.request.sourceIp},${ex.request.sourcePort},${ex.request.destIp},${ex.request.destPort},${ex.response?.duration ?? ''},${ex.request.contentType ?? ''},${ex.request.contentLength ?? ''}`
    ).join('\n');
    return header + rows;
  }

  // ─── Baselines (SQLite) ────────────────────────────────
  getBaseline(endpointKey: string): { avgLatency: number; latencies: number[]; errorCount: number; totalCount: number } | null {
    const row = this.db.prepare('SELECT * FROM baselines WHERE endpoint_key = ?').get(endpointKey) as any;
    if (!row) return null;
    return {
      avgLatency: row.avg_latency,
      latencies: JSON.parse(row.latencies || '[]'),
      errorCount: row.error_count,
      totalCount: row.total_count,
    };
  }

  saveBaseline(endpointKey: string, data: { avgLatency: number; latencies: number[]; errorCount: number; totalCount: number }): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO baselines (endpoint_key, avg_latency, latencies, error_count, total_count, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(endpointKey, data.avgLatency, JSON.stringify(data.latencies.slice(-100)), data.errorCount, data.totalCount, new Date().toISOString());
  }

  // ─── Schemas (SQLite) ──────────────────────────────────
  getSchema(endpointKey: string): { schema: string; seenCount: number } | null {
    const row = this.db.prepare('SELECT * FROM schemas WHERE endpoint_key = ?').get(endpointKey) as any;
    if (!row) return null;
    return { schema: row.schema_data, seenCount: row.seen_count };
  }

  saveSchema(endpointKey: string, schemaData: string, seenCount: number): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO schemas (endpoint_key, schema_data, seen_count, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(endpointKey, schemaData, seenCount, new Date().toISOString());
  }

  // ─── Anomalies (SQLite) ────────────────────────────────
  getRecentAnomalies(limit = 100): any[] {
    return this.db.prepare('SELECT * FROM anomalies ORDER BY timestamp DESC LIMIT ?').all(limit);
  }

  saveAnomaly(anomaly: { id: string; type: string; endpoint: string; method: string; message: string; severity: string; timestamp: string; value: number; baseline: number }): void {
    this.db.prepare(`
      INSERT OR IGNORE INTO anomalies (id, type, endpoint, method, message, severity, timestamp, value, baseline)
      VALUES (@id, @type, @endpoint, @method, @message, @severity, @timestamp, @value, @baseline)
    `).run(anomaly);
  }

  // ─── Stats Queries (SQLite) ────────────────────────────
  getExchangeCount(): number {
    return (this.db.prepare('SELECT COUNT(*) as count FROM exchanges').get() as any).count;
  }

  getExchangeCountByStatus(): Record<string, number> {
    const rows = this.db.prepare(`
      SELECT CAST(response_status / 100 AS INTEGER) as group_num, COUNT(*) as count
      FROM exchanges WHERE response_status IS NOT NULL GROUP BY group_num
    `).all() as any[];
    const result: Record<string, number> = {};
    for (const r of rows) result[`${r.group_num}xx`] = r.count;
    return result;
  }

  getSlowExchanges(limit = 10): CapturedExchange[] {
    return this.db.prepare('SELECT * FROM exchanges WHERE response_duration IS NOT NULL ORDER BY response_duration DESC LIMIT ?')
      .all(limit).map((r: any) => this.rowToExchange(r));
  }

  // ─── Health Targets (SQLite) ───────────────────────
  getHealthTargets(): HealthCheckTarget[] {
    return this.db.prepare('SELECT * FROM health_targets').all().map((r: any) => ({
      id: r.id, name: r.name, url: r.url, method: r.method || 'GET',
      expectedStatus: r.expected_status || undefined, timeoutMs: r.timeout_ms || 5000,
      enabled: r.enabled === 1, machineId: r.machine_id || undefined,
    }));
  }

  saveHealthTarget(target: HealthCheckTarget): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO health_targets (id, name, url, method, expected_status, timeout_ms, enabled, machine_id)
      VALUES (@id, @name, @url, @method, @expectedStatus, @timeoutMs, @enabled, @machineId)
    `).run({
      id: target.id, name: target.name, url: target.url, method: target.method,
      expectedStatus: target.expectedStatus || null, timeoutMs: target.timeoutMs,
      enabled: target.enabled ? 1 : 0, machineId: target.machineId || null,
    });
  }

  deleteHealthTarget(id: string): void {
    this.db.prepare('DELETE FROM health_results WHERE target_id = ?').run(id);
    this.db.prepare('DELETE FROM health_targets WHERE id = ?').run(id);
  }

  // ─── Health Results (SQLite) ───────────────────────
  insertHealthResult(result: HealthCheckResult): void {
    this.db.prepare(`
      INSERT INTO health_results (id, target_id, timestamp, status, status_code, response_time_ms, error)
      VALUES (@id, @targetId, @timestamp, @status, @statusCode, @responseTimeMs, @error)
    `).run({
      id: result.id, targetId: result.targetId, timestamp: result.timestamp,
      status: result.status, statusCode: result.statusCode || null,
      responseTimeMs: result.responseTimeMs || null, error: result.error || null,
    });
  }

  getHealthResults(targetId: string, limit = 1000): HealthCheckResult[] {
    return this.db.prepare('SELECT * FROM health_results WHERE target_id = ? ORDER BY timestamp DESC LIMIT ?')
      .all(targetId, limit).map((r: any) => ({
        id: r.id, targetId: r.target_id, timestamp: r.timestamp,
        status: r.status, statusCode: r.status_code || undefined,
        responseTimeMs: r.response_time_ms || undefined, error: r.error || undefined,
      }));
  }

  getHealthSummaries(): HealthCheckSummary[] {
    const targets = this.getHealthTargets();
    return targets.map((target) => {
      const history = this.getHealthResults(target.id, 500);
      const upCount = history.filter((r) => r.status === 'up').length;
      const uptimePercent = history.length > 0 ? Math.round((upCount / history.length) * 10000) / 100 : 0;
      const avgResponseTime = history.length > 0
        ? Math.round(history.reduce((s, r) => s + (r.responseTimeMs || 0), 0) / history.length)
        : 0;
      return {
        target,
        currentStatus: history.length > 0 ? history[0].status : 'unknown' as const,
        uptimePercent,
        avgResponseTime,
        lastCheck: history[0],
        history: history.reverse(),
      };
    });
  }

  cleanOldHealthResults(daysToKeep = 7): void {
    const cutoff = new Date(Date.now() - daysToKeep * 86400000).toISOString();
    this.db.prepare('DELETE FROM health_results WHERE timestamp < ?').run(cutoff);
  }

  // ─── App Settings (SQLite) ────────────────────────
  getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as any;
    return row?.value || null;
  }

  saveSetting(key: string, value: string): void {
    this.db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(key, value);
  }
}

export const storageService = new StorageService();
