const express = require('express');
const cors = require('cors');
const { correlationMiddleware, rateLimitMiddleware, logMiddleware, makeRequest } = require('./shared');

const app = express();
const PORT = 9089;

app.use(cors());
app.use(express.json());
app.use(correlationMiddleware);
app.use(logMiddleware('gateway'));
app.use(rateLimitMiddleware(300, 60000));

const SERVICES = {
  users: 'http://localhost:9090',
  orders: 'http://localhost:9091',
};

// ─── Proxy routes to User Service ────────────────────
app.get('/api/v2/users', proxy('users', '/users'));
app.get('/api/v2/users/:id', proxy('users', (req) => `/users/${req.params.id}`));
app.post('/api/v2/users', proxy('users', '/users', 'POST'));
app.put('/api/v2/users/:id', proxy('users', (req) => `/users/${req.params.id}`, 'PUT'));
app.delete('/api/v2/users/:id', proxy('users', (req) => `/users/${req.params.id}`, 'DELETE'));

// ─── Proxy routes to Order Service ───────────────────
app.get('/api/v2/orders', proxy('orders', '/orders'));
app.get('/api/v2/orders/stats', proxy('orders', '/orders/stats'));
app.get('/api/v2/orders/:id', proxy('orders', (req) => `/orders/${req.params.id}`));
app.post('/api/v2/orders', proxy('orders', '/orders', 'POST'));
app.put('/api/v2/orders/:id/status', proxy('orders', (req) => `/orders/${req.params.id}/status`, 'PUT'));

// ─── Aggregated endpoint (calls both services) ──────
app.get('/api/v2/dashboard', async (req, res) => {
  try {
    const [usersResp, ordersResp, statsResp] = await Promise.all([
      makeRequest(`${SERVICES.users}/users?limit=5`, { headers: { 'x-correlation-id': req.correlationId } }),
      makeRequest(`${SERVICES.orders}/orders?limit=5`, { headers: { 'x-correlation-id': req.correlationId } }),
      makeRequest(`${SERVICES.orders}/orders/stats`, { headers: { 'x-correlation-id': req.correlationId } }),
    ]);

    res.json({
      users: usersResp.body,
      orders: ordersResp.body,
      stats: statsResp.body,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(502).json({ error: 'One or more services unavailable', details: err.message });
  }
});

// ─── Health check (calls all services) ───────────────
app.get('/api/v2/health', async (req, res) => {
  const checks = {};
  for (const [name, url] of Object.entries(SERVICES)) {
    try {
      const resp = await makeRequest(`${url}/health`, { headers: { 'x-correlation-id': req.correlationId } });
      checks[name] = { status: 'up', ...resp.body };
    } catch {
      checks[name] = { status: 'down' };
    }
  }
  const allUp = Object.values(checks).every(c => c.status === 'up');
  res.status(allUp ? 200 : 503).json({ status: allUp ? 'ok' : 'degraded', services: checks, gateway: { uptime: process.uptime() } });
});

// ─── 404 catch-all ───────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found', path: req.path, method: req.method });
});

function proxy(service, pathFn, method) {
  return async (req, res) => {
    const targetPath = typeof pathFn === 'function' ? pathFn(req) : pathFn;
    const queryString = Object.keys(req.query).length ? '?' + new URLSearchParams(req.query).toString() : '';
    const url = `${SERVICES[service]}${targetPath}${queryString}`;

    try {
      const resp = await makeRequest(url, {
        method: method || req.method,
        headers: {
          'x-correlation-id': req.correlationId,
          'x-forwarded-for': req.ip,
          'x-gateway-timestamp': new Date().toISOString(),
        },
        body: ['POST', 'PUT', 'PATCH'].includes(req.method) ? req.body : undefined,
      });

      // Forward rate limit headers
      if (resp.headers['x-ratelimit-remaining']) res.setHeader('X-RateLimit-Remaining', resp.headers['x-ratelimit-remaining']);
      if (resp.headers['x-ratelimit-limit']) res.setHeader('X-RateLimit-Limit', resp.headers['x-ratelimit-limit']);

      res.status(resp.status).json(resp.body);
    } catch (err) {
      res.status(502).json({ error: `${service} service unavailable`, details: err.message });
    }
  };
}

app.listen(PORT, () => console.log(`[gateway] Running on http://localhost:${PORT}`));
