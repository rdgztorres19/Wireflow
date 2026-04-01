import { normalizeEndpoint } from './smart-grouping';
import type { CapturedExchange } from '../../shared/types';

interface EndpointDoc {
  method: string;
  path: string;
  description: string;
  queryParams: Map<string, { example: string; seen: number }>;
  requestHeaders: Map<string, string>;
  requestBodyExample: string | null;
  requestContentType: string | null;
  responseStatusCodes: Map<number, number>;
  responseBodyExample: string | null;
  responseContentType: string | null;
  responseHeaders: Map<string, string>;
  count: number;
}

export function generateMarkdownDocs(exchanges: CapturedExchange[]): string {
  const endpoints = buildEndpointDocs(exchanges);
  const lines: string[] = [];

  lines.push('# API Documentation');
  lines.push(`> Auto-generated from ${exchanges.length} captured requests by HTTP Observer`);
  lines.push(`> Generated on ${new Date().toLocaleString()}`);
  lines.push('');
  lines.push('## Table of Contents');
  lines.push('');
  for (const ep of endpoints) {
    const anchor = `${ep.method.toLowerCase()}-${ep.path.replace(/[^a-z0-9]/gi, '-')}`;
    lines.push(`- [${ep.method} ${ep.path}](#${anchor})`);
  }
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const ep of endpoints) {
    lines.push(`## ${ep.method} ${ep.path}`);
    lines.push('');
    lines.push(`**${ep.count} requests observed**`);
    lines.push('');

    // Query params
    if (ep.queryParams.size > 0) {
      lines.push('### Query Parameters');
      lines.push('');
      lines.push('| Parameter | Example | Seen |');
      lines.push('|-----------|---------|------|');
      for (const [name, { example, seen }] of ep.queryParams) {
        lines.push(`| \`${name}\` | \`${example.substring(0, 60)}\` | ${seen}x |`);
      }
      lines.push('');
    }

    // Request headers
    if (ep.requestHeaders.size > 0) {
      lines.push('### Request Headers');
      lines.push('');
      lines.push('| Header | Example Value |');
      lines.push('|--------|---------------|');
      for (const [name, value] of ep.requestHeaders) {
        if (['host', 'connection', 'accept-encoding', 'content-length'].includes(name)) continue;
        lines.push(`| \`${name}\` | \`${value.substring(0, 80)}\` |`);
      }
      lines.push('');
    }

    // Request body
    if (ep.requestBodyExample) {
      lines.push('### Request Body');
      lines.push('');
      lines.push(`Content-Type: \`${ep.requestContentType || 'unknown'}\``);
      lines.push('');
      lines.push('```json');
      lines.push(formatJsonSafe(ep.requestBodyExample));
      lines.push('```');
      lines.push('');
    }

    // Response status codes
    lines.push('### Response Status Codes');
    lines.push('');
    lines.push('| Status | Count |');
    lines.push('|--------|-------|');
    for (const [status, count] of [...ep.responseStatusCodes.entries()].sort()) {
      lines.push(`| ${status} | ${count}x |`);
    }
    lines.push('');

    // Response body
    if (ep.responseBodyExample) {
      lines.push('### Response Body');
      lines.push('');
      lines.push(`Content-Type: \`${ep.responseContentType || 'unknown'}\``);
      lines.push('');
      lines.push('```json');
      lines.push(formatJsonSafe(ep.responseBodyExample));
      lines.push('```');
      lines.push('');
    }

    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export function generateOpenApiYaml(exchanges: CapturedExchange[]): string {
  const endpoints = buildEndpointDocs(exchanges);
  const hosts = new Set(exchanges.map((e) => e.request.host).filter(Boolean));
  const host = [...hosts][0] || 'localhost';

  const lines: string[] = [];
  lines.push('openapi: "3.0.3"');
  lines.push('info:');
  lines.push('  title: API Documentation (Auto-generated)');
  lines.push('  version: "1.0.0"');
  lines.push(`  description: Generated from ${exchanges.length} captured requests`);
  lines.push('servers:');
  lines.push(`  - url: http://${host}`);
  lines.push('paths:');

  // Group by path
  const byPath = new Map<string, EndpointDoc[]>();
  for (const ep of endpoints) {
    if (!byPath.has(ep.path)) byPath.set(ep.path, []);
    byPath.get(ep.path)!.push(ep);
  }

  for (const [path, eps] of byPath) {
    const oaPath = path.replace(/\{id\}/g, '{id}');
    lines.push(`  ${oaPath}:`);
    for (const ep of eps) {
      lines.push(`    ${ep.method.toLowerCase()}:`);
      lines.push(`      summary: ${ep.method} ${ep.path}`);
      lines.push(`      operationId: ${ep.method.toLowerCase()}${ep.path.replace(/[^a-zA-Z0-9]/g, '_')}`);

      // Parameters
      if (ep.queryParams.size > 0) {
        lines.push('      parameters:');
        for (const [name, { example }] of ep.queryParams) {
          lines.push(`        - name: ${name}`);
          lines.push('          in: query');
          lines.push(`          example: "${example.substring(0, 60)}"`);
          lines.push('          schema:');
          lines.push('            type: string');
        }
      }

      // Request body
      if (ep.requestBodyExample) {
        lines.push('      requestBody:');
        lines.push('        content:');
        lines.push(`          ${ep.requestContentType || 'application/json'}:`);
        lines.push('            schema:');
        lines.push('              type: object');
      }

      // Responses
      lines.push('      responses:');
      for (const [status] of ep.responseStatusCodes) {
        lines.push(`        "${status}":`);
        lines.push(`          description: ${status >= 400 ? 'Error' : 'Success'}`);
      }
    }
  }

  return lines.join('\n');
}

function buildEndpointDocs(exchanges: CapturedExchange[]): EndpointDoc[] {
  const map = new Map<string, EndpointDoc>();

  for (const ex of exchanges) {
    const normalized = normalizeEndpoint(ex.request.path);
    const key = `${ex.request.method} ${normalized}`;

    if (!map.has(key)) {
      map.set(key, {
        method: ex.request.method,
        path: normalized,
        description: '',
        queryParams: new Map(),
        requestHeaders: new Map(),
        requestBodyExample: null,
        requestContentType: null,
        responseStatusCodes: new Map(),
        responseBodyExample: null,
        responseContentType: null,
        responseHeaders: new Map(),
        count: 0,
      });
    }

    const doc = map.get(key)!;
    doc.count++;

    // Collect query params
    for (const [k, v] of Object.entries(ex.request.queryParams)) {
      const existing = doc.queryParams.get(k);
      doc.queryParams.set(k, { example: existing?.example || v, seen: (existing?.seen || 0) + 1 });
    }

    // Collect headers (first seen)
    for (const [k, v] of Object.entries(ex.request.headers)) {
      if (!doc.requestHeaders.has(k)) doc.requestHeaders.set(k, v);
    }

    // Request body example (keep first non-empty)
    if (ex.request.body && !doc.requestBodyExample) {
      doc.requestBodyExample = ex.request.body;
      doc.requestContentType = ex.request.contentType || null;
    }

    // Response
    if (ex.response) {
      doc.responseStatusCodes.set(ex.response.statusCode, (doc.responseStatusCodes.get(ex.response.statusCode) || 0) + 1);
      if (ex.response.body && !doc.responseBodyExample && ex.response.statusCode < 400) {
        doc.responseBodyExample = ex.response.body;
        doc.responseContentType = ex.response.contentType || null;
      }
      for (const [k, v] of Object.entries(ex.response.headers)) {
        if (!doc.responseHeaders.has(k)) doc.responseHeaders.set(k, v);
      }
    }
  }

  return [...map.values()].sort((a, b) => b.count - a.count);
}

function formatJsonSafe(str: string): string {
  try { return JSON.stringify(JSON.parse(str), null, 2); } catch { return str; }
}
