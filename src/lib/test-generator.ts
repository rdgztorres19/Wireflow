import type { CapturedExchange } from '../../shared/types';
import { normalizeEndpoint } from './smart-grouping';

export function generateJestTest(ex: CapturedExchange): string {
  const headers = Object.entries(ex.request.headers)
    .filter(([k]) => !['host', 'connection', 'accept-encoding', 'content-length'].includes(k))
    .map(([k, v]) => `      '${k}': '${v}'`)
    .join(',\n');

  const bodyArg = ex.request.body ? `,\n    body: ${formatBody(ex.request.body)}` : '';

  return `import { describe, it, expect } from '@jest/globals';

describe('${ex.request.method} ${normalizeEndpoint(ex.request.path)}', () => {
  it('should return ${ex.response?.statusCode || 200}', async () => {
    const response = await fetch('${ex.request.fullUrl}', {
      method: '${ex.request.method}',
      headers: {
${headers}
      }${bodyArg}
    });

    expect(response.status).toBe(${ex.response?.statusCode || 200});
${ex.response?.contentType?.includes('json') ? `
    const data = await response.json();
    expect(data).toBeDefined();
${generateJsonAssertions(ex.response?.body)}` : ''}
  });
});
`;
}

export function generateCurlScript(ex: CapturedExchange): string {
  const headers = Object.entries(ex.request.headers)
    .filter(([k]) => !['host', 'connection', 'accept-encoding'].includes(k))
    .map(([k, v]) => `  -H '${k}: ${v}' \\`)
    .join('\n');

  const body = ex.request.body ? `\n  -d '${ex.request.body.replace(/'/g, "\\'")}' \\` : '';

  return `#!/bin/bash
# Auto-generated test for ${ex.request.method} ${normalizeEndpoint(ex.request.path)}
# Generated from captured traffic

STATUS=$(curl -s -o /tmp/response.json -w "%{http_code}" \\
  -X ${ex.request.method} \\
${headers}${body}
  '${ex.request.fullUrl}')

echo "Status: $STATUS"

if [ "$STATUS" -eq "${ex.response?.statusCode || 200}" ]; then
  echo "PASS: Expected ${ex.response?.statusCode || 200}, got $STATUS"
else
  echo "FAIL: Expected ${ex.response?.statusCode || 200}, got $STATUS"
  exit 1
fi

echo "Response:"
cat /tmp/response.json | python3 -m json.tool 2>/dev/null || cat /tmp/response.json
`;
}

export function generatePostmanCollection(exchanges: CapturedExchange[]): string {
  const items = exchanges.map((ex) => ({
    name: `${ex.request.method} ${normalizeEndpoint(ex.request.path)}`,
    request: {
      method: ex.request.method,
      header: Object.entries(ex.request.headers)
        .filter(([k]) => !['host', 'connection', 'accept-encoding', 'content-length'].includes(k))
        .map(([key, value]) => ({ key, value })),
      url: {
        raw: ex.request.fullUrl,
        host: [ex.request.host],
        path: ex.request.path.split('/').filter(Boolean),
        query: Object.entries(ex.request.queryParams).map(([key, value]) => ({ key, value })),
      },
      body: ex.request.body ? {
        mode: 'raw',
        raw: ex.request.body,
        options: { raw: { language: 'json' } },
      } : undefined,
    },
    response: [],
  }));

  return JSON.stringify({
    info: {
      name: 'HTTP Observer - Generated Collection',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: items,
  }, null, 2);
}

function formatBody(body: string): string {
  try {
    JSON.parse(body);
    return `JSON.stringify(${body})`;
  } catch {
    return `'${body.replace(/'/g, "\\'")}'`;
  }
}

function generateJsonAssertions(body?: string): string {
  if (!body) return '';
  try {
    const obj = JSON.parse(body);
    const assertions: string[] = [];
    if (typeof obj === 'object' && obj !== null && !Array.isArray(obj)) {
      for (const key of Object.keys(obj).slice(0, 5)) {
        assertions.push(`    expect(data).toHaveProperty('${key}');`);
      }
    }
    if (Array.isArray(obj)) {
      assertions.push(`    expect(Array.isArray(data)).toBe(true);`);
    }
    return assertions.join('\n');
  } catch {
    return '';
  }
}
