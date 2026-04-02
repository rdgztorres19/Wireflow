const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const { correlationMiddleware, rateLimitMiddleware, logMiddleware } = require('./shared');

const app = express();
const PORT = 9090;

app.use(cors());
app.use(express.json());
app.use(correlationMiddleware);
app.use(logMiddleware('user-service'));
app.use(rateLimitMiddleware(200, 60000));

// ─── In-memory database ─────────────────────────────
const users = [
  { id: '1', name: 'Alice Johnson', email: 'alice@example.com', role: 'admin', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=alice', metadata: { loginCount: 142, lastLogin: '2026-03-30T10:00:00Z', preferences: { theme: 'dark', language: 'en', notifications: true, timezone: 'America/New_York' } }, createdAt: '2025-01-15T08:00:00Z' },
  { id: '2', name: 'Bob Smith', email: 'bob@example.com', role: 'user', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=bob', metadata: { loginCount: 87, lastLogin: '2026-03-29T14:30:00Z', preferences: { theme: 'light', language: 'es', notifications: false, timezone: 'Europe/Madrid' } }, createdAt: '2025-02-20T12:00:00Z' },
  { id: '3', name: 'Charlie Brown', email: 'charlie@example.com', role: 'user', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=charlie', metadata: { loginCount: 23, lastLogin: '2026-03-28T09:15:00Z', preferences: { theme: 'dark', language: 'en', notifications: true, timezone: 'America/Chicago' } }, createdAt: '2025-03-10T16:00:00Z' },
  { id: '4', name: 'Diana Prince', email: 'diana@example.com', role: 'moderator', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=diana', metadata: { loginCount: 256, lastLogin: '2026-03-31T08:00:00Z', preferences: { theme: 'system', language: 'fr', notifications: true, timezone: 'Europe/Paris' } }, createdAt: '2025-01-05T10:00:00Z' },
  { id: '5', name: 'Eve Wilson', email: 'eve@example.com', role: 'user', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=eve', metadata: { loginCount: 5, lastLogin: '2026-03-25T18:00:00Z', preferences: { theme: 'dark', language: 'en', notifications: false, timezone: 'America/Los_Angeles' } }, createdAt: '2025-04-01T09:00:00Z' },
];

// Simulate random failures (10% chance of 500)
let failureMode = false;
let failureCounter = 0;

// ─── Routes ──────────────────────────────────────────

// GET /users - list all users (large payload)
app.get('/users', (req, res) => {
  if (shouldFail()) return res.status(500).json({ error: 'Database connection timeout', code: 'DB_TIMEOUT' });

  const { role, limit, fields } = req.query;
  let result = [...users];

  if (role) result = result.filter(u => u.role === role);
  if (limit) result = result.slice(0, parseInt(limit));

  // If fields specified, only return those fields
  if (fields) {
    const fieldList = fields.split(',');
    result = result.map(u => {
      const filtered = {};
      for (const f of fieldList) if (u[f] !== undefined) filtered[f] = u[f];
      filtered.id = u.id;
      return filtered;
    });
  }

  // Simulate slow response sometimes
  const delay = Math.random() < 0.15 ? 800 + Math.random() * 2000 : 10 + Math.random() * 50;
  setTimeout(() => {
    res.json({ users: result, total: result.length, page: 1 });
  }, delay);
});

// GET /users/:id - get single user
app.get('/users/:id', (req, res) => {
  if (shouldFail()) return res.status(500).json({ error: 'Internal server error', code: 'UNKNOWN' });

  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found', userId: req.params.id });

  const delay = 5 + Math.random() * 30;
  setTimeout(() => res.json(user), delay);
});

// POST /users - create user
app.post('/users', (req, res) => {
  if (shouldFail()) return res.status(503).json({ error: 'Service temporarily unavailable', code: 'SERVICE_UNAVAILABLE' });

  const { name, email, role } = req.body;
  if (!name || !email) return res.status(400).json({ error: 'Name and email are required', fields: { name: !name ? 'required' : 'ok', email: !email ? 'required' : 'ok' } });
  if (users.find(u => u.email === email)) return res.status(409).json({ error: 'Email already exists', email });

  const newUser = { id: uuidv4(), name, email, role: role || 'user', avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${name}`, metadata: { loginCount: 0, lastLogin: null, preferences: { theme: 'dark', language: 'en', notifications: true, timezone: 'UTC' } }, createdAt: new Date().toISOString() };
  users.push(newUser);
  res.status(201).json(newUser);
});

// PUT /users/:id - update user
app.put('/users/:id', (req, res) => {
  const idx = users.findIndex(u => u.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'User not found' });
  users[idx] = { ...users[idx], ...req.body, id: req.params.id };
  res.json(users[idx]);
});

// DELETE /users/:id - delete user
app.delete('/users/:id', (req, res) => {
  const idx = users.findIndex(u => u.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'User not found' });
  users.splice(idx, 1);
  res.status(204).end();
});

// GET /users/:id/validate - validate user exists (used by order-service)
app.get('/users/:id/validate', (req, res) => {
  if (shouldFail()) return res.status(500).json({ error: 'Validation service error' });
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ valid: false, reason: 'User not found' });
  res.json({ valid: true, userId: user.id, name: user.name, role: user.role });
});

// GET /health
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'user-service', uptime: process.uptime(), failureMode });
});

// POST /admin/failure-mode - toggle failure mode
app.post('/admin/failure-mode', (req, res) => {
  failureMode = req.body.enabled !== undefined ? req.body.enabled : !failureMode;
  res.json({ failureMode });
});

function shouldFail() {
  if (failureMode) return true;
  failureCounter++;
  // 8% random failure rate
  return Math.random() < 0.08;
}

app.listen(PORT, () => console.log(`[user-service] Running on http://localhost:${PORT}`));
