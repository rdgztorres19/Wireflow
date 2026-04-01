import type { CapturedExchange } from '../../shared/types';
import { normalizeEndpoint } from './smart-grouping';

/**
 * Generate a standalone Express mock server from captured traffic.
 */
export function generateMockServer(exchanges: CapturedExchange[]): { packageJson: string; serverJs: string } {
  // Group by normalized endpoint
  const routes = new Map<string, CapturedExchange>();
  for (const ex of exchanges) {
    if (!ex.response) continue;
    const key = `${ex.request.method} ${normalizeEndpoint(ex.request.path)}`;
    // Keep the last response for each endpoint
    routes.set(key, ex);
  }

  const routeHandlers = [...routes.entries()].map(([key, ex]) => {
    const [method] = key.split(' ');
    const path = normalizeEndpoint(ex.request.path).replace(/\{id\}/g, ':id');
    const statusCode = ex.response!.statusCode;
    const contentType = ex.response!.contentType || 'application/json';
    let responseBody: string;

    try {
      const parsed = JSON.parse(ex.response!.body || '{}');
      responseBody = JSON.stringify(parsed, null, 2);
    } catch {
      responseBody = JSON.stringify(ex.response!.body || '');
    }

    return `
// ${method} ${ex.request.path}
app.${method.toLowerCase()}('${path}', (req, res) => {
  res.status(${statusCode}).type('${contentType}').send(${responseBody.includes('\n') ? '`' + responseBody + '`' : responseBody});
});`;
  }).join('\n');

  const serverJs = `const express = require('express');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3333;

app.use(cors());
app.use(express.json());

// Log all requests
app.use((req, res, next) => {
  console.log(\`\${req.method} \${req.path}\`);
  next();
});
${routeHandlers}

// Catch-all
app.use((req, res) => {
  res.status(404).json({ error: 'Not found', path: req.path });
});

app.listen(PORT, () => {
  console.log(\`Mock server running on http://localhost:\${PORT}\`);
  console.log('Routes:');
${[...routes.entries()].map(([key]) => {
  const [method, ...pathParts] = key.split(' ');
  return `  console.log('  ${method} ${pathParts.join(' ')}');`;
}).join('\n')}
});
`;

  const packageJson = JSON.stringify({
    name: 'http-observer-mock-server',
    version: '1.0.0',
    description: 'Mock server generated from captured HTTP traffic',
    main: 'server.js',
    scripts: { start: 'node server.js' },
    dependencies: { express: '^4.18.0', cors: '^2.8.5' },
  }, null, 2);

  return { packageJson, serverJs };
}
