import { EventEmitter } from 'node:events';
import type {
  CapturedExchange,
  CaptureConfig,
  HttpMethod,
  HttpRequest,
  HttpResponse,
  MachineConnection,
} from '../../../../shared/types';

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS', 'CONNECT', 'TRACE']);
const TIMESTAMP_RE = /^\d{2}:\d{2}:\d{2}\.\d+\s/; // matches any tcpdump packet header (timestamp at start)
// IPv4: 127.0.0.1.54321 > 127.0.0.1.8089
const IPV4_PORT_RE = /(\d+\.\d+\.\d+\.\d+)\.(\d+)\s*>\s*(\d+\.\d+\.\d+\.\d+)\.(\d+)/;
// IPv6: ::1.54321 > ::1.8089  or  fe80::1.54321 > fe80::1.8089
const IPV6_PORT_RE = /([0-9a-f:]+)\.(\d+)\s*>\s*([0-9a-f:]+)\.(\d+)/i;
const HTTP_REQUEST_RE = /(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS|CONNECT|TRACE)\s+(\/\S*)\s+(HTTP\/[\d.]+)/;
const HTTP_RESPONSE_RE = /(HTTP\/[\d.]+)\s+(\d{3})\s*(.*)/;

interface PacketContext {
  sourceIp: string;
  sourcePort: number;
  destIp: string;
  destPort: number;
  timestamp: string;
}

interface PendingRequest {
  exchange: CapturedExchange;
  destPort: number;
  sourcePort: number;
  createdAt: number;
}

/**
 * Parses tcpdump -A output which looks like:
 *
 * 19:30:45.123456 IP 127.0.0.1.54321 > 127.0.0.1.8089: Flags [P.], ...
 * E.....@.@......   <-- binary IP header (garbage in ASCII)
 * GET /api/test HTTP/1.1
 * Host: localhost:8089
 * User-Agent: curl/7.88
 * Accept: *\/*
 *
 * 19:30:45.234567 IP 127.0.0.1.8089 > 127.0.0.1.54321: Flags [P.], ...
 * E.....@.@......
 * HTTP/1.1 200 OK
 * Content-Type: application/json
 *
 * {"result":"ok"}
 */
export class TcpdumpParser extends EventEmitter {
  private connection: MachineConnection;
  private config: CaptureConfig;
  private counter = 0;

  // Current packet being assembled
  private currentPacket: PacketContext | null = null;
  private currentLines: string[] = [];

  // Pending requests waiting for a response match
  private pendingRequests: Map<string, PendingRequest> = new Map();

  // Cleanup interval
  private cleanupTimer: ReturnType<typeof setInterval>;

  constructor(connection: MachineConnection, config: CaptureConfig) {
    super();
    this.connection = connection;
    this.config = config;

    // Clean up old pending requests every 30 seconds
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [key, pending] of this.pendingRequests) {
        // Emit requests without responses after 30s
        if (now - pending.createdAt > 30000) {
          this.emit('exchange', pending.exchange);
          this.pendingRequests.delete(key);
        }
      }
    }, 30000);
  }

  destroy(): void {
    clearInterval(this.cleanupTimer);
    // Flush remaining pending requests
    for (const [, pending] of this.pendingRequests) {
      this.emit('exchange', pending.exchange);
    }
    this.pendingRequests.clear();
  }

  private feedCount = 0;

  feedLine(line: string): void {
    // Strip terminal control characters (from `script` command)
    // eslint-disable-next-line no-control-regex
    line = line.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|\x1b\[[0-9;]*[a-zA-Z]/g, '').replace(/\r/g, '');
    if (!line.trim()) return;

    this.feedCount++;
    if (this.feedCount <= 20) {
      console.log(`[parser] line ${this.feedCount}: ${line.substring(0, 150)}`);
    }

    // Check if this is a new packet header (starts with timestamp)
    if (TIMESTAMP_RE.test(line)) {
      console.log(`[parser] TIMESTAMP detected, accumulated ${this.currentLines.length} lines for previous packet`);
      // Process the previous packet if we have one
      if (this.currentPacket && this.currentLines.length > 0) {
        this.processPacket(this.currentPacket, this.currentLines);
      }

      // Start new packet
      this.currentPacket = this.parsePacketHeader(line);
      this.currentLines = [];
      return;
    }

    // Accumulate lines for current packet
    if (this.currentPacket) {
      this.currentLines.push(line);
    }
  }

  private parsePacketHeader(line: string): PacketContext | null {
    // Check the line actually contains IP traffic (not just any timestamped line)
    if (!line.includes(' IP ') && !line.includes(' IP6 ')) {
      return null;
    }

    // Try IPv4 first, then IPv6
    let srcIp: string, srcPort: number, dstIp: string, dstPort: number;

    const ipv4Match = line.match(IPV4_PORT_RE);
    if (ipv4Match) {
      srcIp = ipv4Match[1];
      srcPort = parseInt(ipv4Match[2], 10);
      dstIp = ipv4Match[3];
      dstPort = parseInt(ipv4Match[4], 10);
    } else {
      const ipv6Match = line.match(IPV6_PORT_RE);
      if (!ipv6Match) {
        return null;
      }
      srcIp = ipv6Match[1];
      srcPort = parseInt(ipv6Match[2], 10);
      dstIp = ipv6Match[3];
      dstPort = parseInt(ipv6Match[4], 10);
    }

    const tsMatch = line.match(/^(\d{2}:\d{2}:\d{2}\.\d+)/);
    const timestamp = tsMatch ? tsMatch[1] : '';

    return { sourceIp: srcIp, sourcePort: srcPort, destIp: dstIp, destPort: dstPort, timestamp };
  }

  private processCount = 0;

  private processPacket(ctx: PacketContext, lines: string[]): void {
    this.processCount++;
    // Log first 10 packets with more than 2 lines (likely HTTP)
    if (lines.length > 2 && this.processCount <= 20) {
      console.log(`[parser] processPacket #${this.processCount} (${lines.length} lines) from ${ctx.sourceIp}.${ctx.sourcePort} > ${ctx.destIp}.${ctx.destPort}`);
      for (let i = 0; i < Math.min(lines.length, 15); i++) {
        // Show printable chars only
        const printable = lines[i].replace(/[^\x20-\x7E]/g, '.');
        console.log(`[parser]   line[${i}]: "${printable.substring(0, 150)}"`);
      }
    }

    // Skip the first line(s) of binary IP header data
    // Find the actual HTTP content by looking for HTTP method or HTTP response
    let httpStartIdx = -1;
    let isRequest = false;
    let isResponse = false;

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;

      if (HTTP_REQUEST_RE.test(trimmed)) {
        httpStartIdx = i;
        isRequest = true;
        console.log(`[parser]   FOUND HTTP REQUEST at line[${i}]: ${trimmed.substring(0, 100)}`);
        break;
      }
      if (HTTP_RESPONSE_RE.test(trimmed)) {
        httpStartIdx = i;
        isResponse = true;
        console.log(`[parser]   FOUND HTTP RESPONSE at line[${i}]: ${trimmed.substring(0, 100)}`);
        break;
      }
    }

    if (httpStartIdx === -1) {
      // No HTTP line found. This might be a continuation packet with body data.
      // Check if there's a pending request from the same source to the same destination.
      const key = `${ctx.destIp}:${ctx.destPort}-${ctx.sourceIp}:${ctx.sourcePort}`;
      const pending = this.pendingRequests.get(key);
      if (pending && !pending.exchange.request.body) {
        // Try to extract readable text from lines (skip binary garbage)
        const textLines = lines.filter((l) => {
          const printable = l.replace(/[^\x20-\x7E]/g, '');
          return printable.length > l.length * 0.5 && printable.length > 5;
        });
        if (textLines.length > 0) {
          pending.exchange.request.body = textLines.join('\n');
        }
      }
      return;
    }

    const httpLines = lines.slice(httpStartIdx);

    if (isRequest) {
      this.processHttpRequest(ctx, httpLines);
    } else if (isResponse) {
      this.processHttpResponse(ctx, httpLines);
    }
  }

  private processHttpRequest(ctx: PacketContext, lines: string[]): void {
    // First line: GET /path HTTP/1.1
    const firstLine = lines[0].trim();
    const match = firstLine.match(HTTP_REQUEST_RE);
    if (!match) return;

    const method = match[1] as HttpMethod;
    const url = match[2];
    const protocol = match[3];

    // Parse headers and body
    const { headers, body } = this.parseHeadersAndBody(lines.slice(1));

    const host = headers['host'] || `${ctx.destIp}:${ctx.destPort}`;
    const isHttps = ctx.destPort === 443;
    const fullUrl = `http${isHttps ? 's' : ''}://${host}${url}`;

    // Parse query params
    const queryParams: Record<string, string> = {};
    const qIdx = url.indexOf('?');
    if (qIdx >= 0) {
      const qs = url.substring(qIdx + 1);
      for (const pair of qs.split('&')) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) {
          const k = decodeURIComponent(pair.substring(0, eqIdx));
          const v = decodeURIComponent(pair.substring(eqIdx + 1));
          queryParams[k] = v;
        }
      }
    }

    // Target filtering is already done by tcpdump's port filter.
    // No need to double-filter here - just let everything through.

    const request: HttpRequest = {
      method,
      url,
      fullUrl,
      path: qIdx >= 0 ? url.substring(0, qIdx) : url,
      queryParams,
      host,
      sourceIp: ctx.sourceIp,
      sourcePort: ctx.sourcePort,
      destIp: ctx.destIp,
      destPort: ctx.destPort,
      headers,
      body: body || undefined,
      contentType: headers['content-type'],
      contentLength: headers['content-length'] ? parseInt(headers['content-length'], 10) : undefined,
      protocol: protocol.replace('HTTP/', ''),
    };

    const exchange: CapturedExchange = {
      id: `req-${Date.now()}-${this.counter++}`,
      request,
      machineId: this.connection.id,
      machineName: this.connection.name,
      timestamp: new Date().toISOString(),
      bookmarked: false,
    };

    // Store as pending, waiting for response
    // Key: destPort-sourcePort (response will come back reversed)
    const key = `${ctx.destIp}:${ctx.destPort}-${ctx.sourceIp}:${ctx.sourcePort}`;
    this.pendingRequests.set(key, {
      exchange,
      destPort: ctx.destPort,
      sourcePort: ctx.sourcePort,
      createdAt: Date.now(),
    });

    // Also emit immediately so the UI shows it right away (without response)
    // We'll update it when the response arrives
    this.emit('exchange', exchange);
  }

  private processHttpResponse(ctx: PacketContext, lines: string[]): void {
    const firstLine = lines[0].trim();
    const match = firstLine.match(HTTP_RESPONSE_RE);
    if (!match) return;

    const statusCode = parseInt(match[2], 10);
    const statusText = match[3].trim();

    // Parse headers and body
    const { headers, body } = this.parseHeadersAndBody(lines.slice(1));

    // Find the matching request (response comes from dest back to source)
    const key = `${ctx.sourceIp}:${ctx.sourcePort}-${ctx.destIp}:${ctx.destPort}`;
    const pending = this.pendingRequests.get(key);

    if (pending) {
      const duration = Date.now() - pending.createdAt;

      const response: HttpResponse = {
        statusCode,
        statusText,
        headers,
        body: body || undefined,
        contentType: headers['content-type'],
        contentLength: headers['content-length'] ? parseInt(headers['content-length'], 10) : undefined,
        duration,
      };

      // Emit updated exchange with response
      const updatedExchange: CapturedExchange = {
        ...pending.exchange,
        response,
      };

      this.emit('exchange', updatedExchange);
      this.pendingRequests.delete(key);
    }
    // If no matching request, ignore the response
  }

  private parseHeadersAndBody(lines: string[]): { headers: Record<string, string>; body: string } {
    const headers: Record<string, string> = {};
    let body = '';
    let inBody = false;

    for (const line of lines) {
      if (inBody) {
        if (body) body += '\n';
        body += line;
        continue;
      }

      // Empty line = start of body
      if (line.trim() === '') {
        inBody = true;
        continue;
      }

      // Check if this line looks like JSON/XML body rather than a header
      // (tcpdump sometimes doesn't have a blank separator line)
      const trimmed = line.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('<')) {
        inBody = true;
        body = line;
        continue;
      }

      // Parse header: Key: Value
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        const key = line.substring(0, colonIdx).trim().toLowerCase();
        const value = line.substring(colonIdx + 1).trim();
        // Validate it looks like a header (no spaces in key)
        if (key && !key.includes(' ') && /^[a-z0-9-]+$/.test(key)) {
          headers[key] = value;
        }
      }
    }

    return { headers, body: body.trim() };
  }
}
