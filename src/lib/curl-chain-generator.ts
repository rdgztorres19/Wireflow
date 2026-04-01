import type { CapturedExchange } from '../../shared/types';

const DYNAMIC_HEADERS = ['authorization', 'cookie', 'x-csrf-token', 'x-xsrf-token', 'set-cookie'];

interface ExtractedVariable {
  name: string;
  source: 'header' | 'body';
  jsonPath?: string;
  headerName?: string;
}

export function generateCurlChainScript(exchanges: CapturedExchange[]): string {
  const lines: string[] = [
    '#!/bin/bash',
    '# Auto-generated API flow script by HTTP Observer',
    '# This script reproduces a sequence of API calls with dynamic token/ID extraction',
    '',
    'set -e',
    'BASE_URL=""  # Set your base URL if needed',
    '',
  ];

  for (let i = 0; i < exchanges.length; i++) {
    const ex = exchanges[i];
    const step = i + 1;
    const varPrefix = `STEP${step}`;

    lines.push(`# ─── Step ${step}: ${ex.request.method} ${ex.request.path} ───`);

    // Build curl command
    let curl = `${varPrefix}_RESPONSE=$(curl -s -w "\\n%{http_code}" \\`;
    curl += `\n  -X ${ex.request.method} \\`;

    // Add headers, replacing dynamic values with variables from previous steps
    for (const [key, value] of Object.entries(ex.request.headers)) {
      if (['host', 'connection', 'accept-encoding', 'content-length'].includes(key.toLowerCase())) continue;

      let headerValue = value;
      // Check if this header value matches a response from a previous step
      if (DYNAMIC_HEADERS.includes(key.toLowerCase()) && i > 0) {
        // Use variable from previous step
        headerValue = `\${STEP${i}_TOKEN}`;
      }
      curl += `\n  -H '${key}: ${headerValue}' \\`;
    }

    // Add body
    if (ex.request.body) {
      let body = ex.request.body;
      // Try to find IDs from previous responses in the body
      for (let prev = i - 1; prev >= 0; prev--) {
        if (exchanges[prev].response?.body) {
          try {
            const prevBody = JSON.parse(exchanges[prev].response!.body!);
            if (prevBody.id) {
              body = body.replace(String(prevBody.id), `\${STEP${prev + 1}_ID}`);
            }
            if (prevBody.token) {
              body = body.replace(prevBody.token, `\${STEP${prev + 1}_TOKEN}`);
            }
          } catch { /* not JSON */ }
        }
      }
      curl += `\n  -d '${body.replace(/'/g, "\\'")}' \\`;
    }

    curl += `\n  '${ex.request.fullUrl}')`;
    lines.push(curl);
    lines.push('');

    // Extract response body and status
    lines.push(`${varPrefix}_STATUS=$(echo "$${varPrefix}_RESPONSE" | tail -1)`);
    lines.push(`${varPrefix}_BODY=$(echo "$${varPrefix}_RESPONSE" | sed '$ d')`);
    lines.push('');

    // Status check
    const expectedStatus = ex.response?.statusCode || 200;
    lines.push(`if [ "$${varPrefix}_STATUS" != "${expectedStatus}" ]; then`);
    lines.push(`  echo "FAIL Step ${step}: Expected ${expectedStatus}, got $${varPrefix}_STATUS"`);
    lines.push(`  echo "$${varPrefix}_BODY"`);
    lines.push('  exit 1');
    lines.push('fi');
    lines.push(`echo "PASS Step ${step}: ${ex.request.method} ${ex.request.path} -> $${varPrefix}_STATUS"`);
    lines.push('');

    // Extract useful values from response for next steps
    if (ex.response?.body && i < exchanges.length - 1) {
      try {
        const body = JSON.parse(ex.response.body);
        if (body.token || body.access_token || body.accessToken) {
          const tokenField = body.token ? 'token' : body.access_token ? 'access_token' : 'accessToken';
          lines.push(`${varPrefix}_TOKEN=$(echo "$${varPrefix}_BODY" | python3 -c "import sys,json; print(json.load(sys.stdin)['${tokenField}'])")`);
        }
        if (body.id) {
          lines.push(`${varPrefix}_ID=$(echo "$${varPrefix}_BODY" | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")`);
        }
      } catch { /* not JSON */ }

      // Extract from response headers
      if (ex.response.headers['set-cookie']) {
        lines.push(`${varPrefix}_COOKIE=$(echo "$${varPrefix}_RESPONSE" | grep -i 'set-cookie' | head -1 | cut -d' ' -f2)`);
      }
    }
    lines.push('');
  }

  lines.push('echo ""');
  lines.push(`echo "All ${exchanges.length} steps passed!"`);

  return lines.join('\n');
}
