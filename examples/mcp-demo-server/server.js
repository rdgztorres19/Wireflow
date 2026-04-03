import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const PORT = 9200;

// ─── In-memory data ──────────────────────────────────────────
const users = [
  { id: '1', name: 'Alice Johnson', email: 'alice@demo.com', role: 'admin', status: 'active', lastLogin: '2026-04-01T10:30:00Z' },
  { id: '2', name: 'Bob Smith', email: 'bob@demo.com', role: 'developer', status: 'active', lastLogin: '2026-04-02T08:15:00Z' },
  { id: '3', name: 'Charlie Brown', email: 'charlie@demo.com', role: 'viewer', status: 'inactive', lastLogin: '2026-03-25T14:00:00Z' },
  { id: '4', name: 'Diana Prince', email: 'diana@demo.com', role: 'admin', status: 'active', lastLogin: '2026-04-02T12:00:00Z' },
  { id: '5', name: 'Eve Wilson', email: 'eve@demo.com', role: 'developer', status: 'active', lastLogin: '2026-04-01T16:45:00Z' },
];

const todos = [
  { id: '1', title: 'Fix login bug', completed: false, priority: 'high', assignee: '2', createdAt: '2026-03-30T09:00:00Z' },
  { id: '2', title: 'Update dependencies', completed: true, priority: 'medium', assignee: '5', createdAt: '2026-03-28T11:00:00Z' },
  { id: '3', title: 'Write unit tests', completed: false, priority: 'high', assignee: '2', createdAt: '2026-04-01T08:00:00Z' },
  { id: '4', title: 'Deploy to staging', completed: false, priority: 'low', assignee: '4', createdAt: '2026-04-02T10:00:00Z' },
  { id: '5', title: 'Code review PR #42', completed: true, priority: 'medium', assignee: '1', createdAt: '2026-04-01T14:00:00Z' },
];

const metrics = {
  cpu: () => Math.round(Math.random() * 80 + 5),
  memory: () => Math.round(Math.random() * 60 + 20),
  disk: () => Math.round(Math.random() * 40 + 30),
  requests_per_sec: () => Math.round(Math.random() * 500 + 50),
  active_connections: () => Math.floor(Math.random() * 200 + 10),
  error_rate: () => Math.round(Math.random() * 5 * 100) / 100,
  uptime_hours: () => Math.floor(Math.random() * 720 + 24),
};

const logs = [];
function addLog(level, message) {
  logs.push({ id: randomUUID().substring(0, 8), timestamp: new Date().toISOString(), level, message });
  if (logs.length > 100) logs.shift();
}
addLog('info', 'MCP Demo Server started');
addLog('info', 'Database connection established');
addLog('warn', 'Cache miss rate above 30%');
addLog('error', 'Failed to connect to external API (retry 1/3)');
addLog('info', 'Retry successful, external API connected');
addLog('warn', 'Memory usage at 75%');
addLog('info', 'Scheduled job "cleanup" completed');

// ─── MCP Server Setup ───────────────────────────────────────
const mcpServer = new McpServer(
  { name: 'wireflow-demo', version: '1.0.0' },
  { capabilities: { tools: {}, resources: {}, prompts: {} } },
);

// ─── Tools ───────────────────────────────────────────────────

// User management
mcpServer.tool('list_users', 'List all users with optional role filter', {
  role: z.string().optional().describe('Filter by role: admin, developer, viewer'),
}, async ({ role }) => {
  await simulateDelay();
  const result = role ? users.filter(u => u.role === role) : users;
  return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
});

mcpServer.tool('get_user', 'Get a user by ID', {
  id: z.string().describe('User ID'),
}, async ({ id }) => {
  await simulateDelay();
  const user = users.find(u => u.id === id);
  if (!user) return { content: [{ type: 'text', text: JSON.stringify({ error: 'User not found' }) }] };
  return { content: [{ type: 'text', text: JSON.stringify(user, null, 2) }] };
});

mcpServer.tool('create_user', 'Create a new user', {
  name: z.string().describe('Full name'),
  email: z.string().describe('Email address'),
  role: z.string().optional().describe('Role: admin, developer, viewer (default: viewer)'),
}, async ({ name, email, role }) => {
  await simulateDelay();
  if (Math.random() < 0.1) {
    addLog('error', `Failed to create user: ${name} - database timeout`);
    return { content: [{ type: 'text', text: JSON.stringify({ error: 'Database timeout', code: 'DB_TIMEOUT' }) }] };
  }
  const newUser = { id: String(users.length + 1), name, email, role: role || 'viewer', status: 'active', lastLogin: null };
  users.push(newUser);
  addLog('info', `User created: ${name} (${email})`);
  return { content: [{ type: 'text', text: JSON.stringify(newUser, null, 2) }] };
});

// Todo management
mcpServer.tool('list_todos', 'List todos with optional filters', {
  completed: z.boolean().optional().describe('Filter by completed status'),
  priority: z.string().optional().describe('Filter by priority: high, medium, low'),
  assignee: z.string().optional().describe('Filter by assignee user ID'),
}, async ({ completed, priority, assignee }) => {
  await simulateDelay();
  let result = [...todos];
  if (completed !== undefined) result = result.filter(t => t.completed === completed);
  if (priority) result = result.filter(t => t.priority === priority);
  if (assignee) result = result.filter(t => t.assignee === assignee);
  return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
});

mcpServer.tool('create_todo', 'Create a new todo item', {
  title: z.string().describe('Todo title'),
  priority: z.string().optional().describe('Priority: high, medium, low (default: medium)'),
  assignee: z.string().optional().describe('Assignee user ID'),
}, async ({ title, priority, assignee }) => {
  await simulateDelay();
  const todo = { id: String(todos.length + 1), title, completed: false, priority: priority || 'medium', assignee: assignee || null, createdAt: new Date().toISOString() };
  todos.push(todo);
  addLog('info', `Todo created: "${title}"`);
  return { content: [{ type: 'text', text: JSON.stringify(todo, null, 2) }] };
});

mcpServer.tool('complete_todo', 'Mark a todo as completed', {
  id: z.string().describe('Todo ID'),
}, async ({ id }) => {
  await simulateDelay();
  const todo = todos.find(t => t.id === id);
  if (!todo) return { content: [{ type: 'text', text: JSON.stringify({ error: 'Todo not found' }) }] };
  todo.completed = true;
  addLog('info', `Todo completed: "${todo.title}"`);
  return { content: [{ type: 'text', text: JSON.stringify({ success: true, todo }, null, 2) }] };
});

// System monitoring
mcpServer.tool('get_system_metrics', 'Get current system metrics (CPU, memory, disk, network)', {}, async () => {
  await simulateDelay();
  const snapshot = {};
  for (const [key, fn] of Object.entries(metrics)) {
    snapshot[key] = fn();
  }
  snapshot.timestamp = new Date().toISOString();
  snapshot.hostname = 'demo-server-01';
  return { content: [{ type: 'text', text: JSON.stringify(snapshot, null, 2) }] };
});

mcpServer.tool('get_logs', 'Get recent application logs', {
  level: z.string().optional().describe('Filter by level: info, warn, error'),
  limit: z.number().optional().describe('Max number of logs (default 20)'),
}, async ({ level, limit }) => {
  await simulateDelay();
  // Generate some fresh logs
  const levels = ['info', 'info', 'info', 'warn', 'error'];
  const messages = [
    'Request processed successfully', 'Cache hit for key user:123', 'Background job executed',
    'Slow query detected (450ms)', 'Rate limit approaching for IP 10.0.0.5',
    'Connection pool exhausted temporarily', 'Webhook delivery failed (timeout)',
  ];
  addLog(levels[Math.floor(Math.random() * levels.length)], messages[Math.floor(Math.random() * messages.length)]);

  let result = [...logs].reverse();
  if (level) result = result.filter(l => l.level === level);
  result = result.slice(0, limit || 20);
  return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
});

mcpServer.tool('run_health_check', 'Run a comprehensive health check on all services', {}, async () => {
  await simulateDelay(500);
  const services = [
    { name: 'database', status: Math.random() > 0.1 ? 'healthy' : 'degraded', latency: Math.round(Math.random() * 50 + 5) },
    { name: 'cache', status: Math.random() > 0.05 ? 'healthy' : 'unhealthy', latency: Math.round(Math.random() * 10 + 1) },
    { name: 'queue', status: Math.random() > 0.15 ? 'healthy' : 'degraded', latency: Math.round(Math.random() * 30 + 10) },
    { name: 'storage', status: 'healthy', latency: Math.round(Math.random() * 100 + 20) },
    { name: 'external-api', status: Math.random() > 0.2 ? 'healthy' : 'unhealthy', latency: Math.round(Math.random() * 500 + 100) },
  ];
  const allHealthy = services.every(s => s.status === 'healthy');
  addLog(allHealthy ? 'info' : 'warn', `Health check: ${allHealthy ? 'All services healthy' : 'Some services degraded'}`);
  return { content: [{ type: 'text', text: JSON.stringify({ overall: allHealthy ? 'healthy' : 'degraded', services, checkedAt: new Date().toISOString() }, null, 2) }] };
});

// Random data generator
mcpServer.tool('generate_random_data', 'Generate random test data of various types', {
  type: z.string().describe('Data type: users, orders, products, events'),
  count: z.number().optional().describe('Number of items (default 5, max 50)'),
}, async ({ type, count }) => {
  await simulateDelay();
  const n = Math.min(count || 5, 50);
  const generators = {
    users: () => ({ id: randomUUID().substring(0, 8), name: randomName(), email: `${randomWord()}@demo.com`, age: Math.floor(Math.random() * 50 + 18) }),
    orders: () => ({ id: `ORD-${Math.floor(Math.random() * 99999)}`, customer: randomName(), total: Math.round(Math.random() * 500 * 100) / 100, status: ['pending', 'shipped', 'delivered'][Math.floor(Math.random() * 3)], items: Math.floor(Math.random() * 10 + 1) }),
    products: () => ({ id: `PRD-${Math.floor(Math.random() * 9999)}`, name: `${randomWord()} ${randomWord()}`, price: Math.round(Math.random() * 200 * 100) / 100, stock: Math.floor(Math.random() * 500), category: ['electronics', 'clothing', 'food', 'books'][Math.floor(Math.random() * 4)] }),
    events: () => ({ id: randomUUID().substring(0, 8), type: ['click', 'pageview', 'purchase', 'signup', 'error'][Math.floor(Math.random() * 5)], user: randomName(), timestamp: new Date(Date.now() - Math.random() * 86400000).toISOString(), metadata: { ip: `10.0.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`, userAgent: 'Mozilla/5.0' } }),
  };
  const gen = generators[type];
  if (!gen) return { content: [{ type: 'text', text: JSON.stringify({ error: `Unknown type: ${type}. Use: users, orders, products, events` }) }] };
  const data = Array.from({ length: n }, gen);
  addLog('info', `Generated ${n} random ${type}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

// Calculator
mcpServer.tool('calculate', 'Perform a mathematical calculation', {
  expression: z.string().describe('Math expression (e.g. "2 + 2", "Math.sqrt(144)", "100 * 1.15")'),
}, async ({ expression }) => {
  try {
    // Safe eval for math only
    const allowed = /^[\d\s+\-*/().%Math.sqrtpowabsceilfloorround,PI]+$/;
    if (!allowed.test(expression)) return { content: [{ type: 'text', text: JSON.stringify({ error: 'Invalid expression' }) }] };
    const result = Function(`"use strict"; return (${expression})`)();
    return { content: [{ type: 'text', text: JSON.stringify({ expression, result }, null, 2) }] };
  } catch (err) {
    return { content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }] };
  }
});

// ─── Resources ───────────────────────────────────────────────

mcpServer.resource('users-list', 'demo://users', async () => ({
  contents: [{ uri: 'demo://users', mimeType: 'application/json', text: JSON.stringify(users, null, 2) }],
}));

mcpServer.resource('todos-list', 'demo://todos', async () => ({
  contents: [{ uri: 'demo://todos', mimeType: 'application/json', text: JSON.stringify(todos, null, 2) }],
}));

mcpServer.resource('server-info', 'demo://server-info', async () => ({
  contents: [{ uri: 'demo://server-info', mimeType: 'application/json', text: JSON.stringify({
    name: 'wireflow-demo',
    version: '1.0.0',
    uptime: process.uptime(),
    nodeVersion: process.version,
    platform: process.platform,
    pid: process.pid,
    memory: process.memoryUsage(),
  }, null, 2) }],
}));

mcpServer.resource('recent-logs', 'demo://logs', async () => ({
  contents: [{ uri: 'demo://logs', mimeType: 'application/json', text: JSON.stringify(logs.slice(-20), null, 2) }],
}));

// ─── Prompts ─────────────────────────────────────────────────

mcpServer.prompt('summarize_todos', 'Generate a summary of current todo status', {}, async () => ({
  messages: [{ role: 'user', content: { type: 'text', text: `Summarize the following todos and prioritize what needs attention:\n\n${JSON.stringify(todos, null, 2)}` } }],
}));

mcpServer.prompt('analyze_metrics', 'Analyze system metrics and provide recommendations', {}, async () => {
  const snapshot = {};
  for (const [key, fn] of Object.entries(metrics)) snapshot[key] = fn();
  return {
    messages: [{ role: 'user', content: { type: 'text', text: `Analyze these system metrics and provide recommendations:\n\n${JSON.stringify(snapshot, null, 2)}` } }],
  };
});

mcpServer.prompt('draft_message', 'Draft a message to a user', {
  userId: z.string().describe('User ID to draft message for'),
  topic: z.string().describe('Message topic'),
}, async ({ userId, topic }) => {
  const user = users.find(u => u.id === userId);
  return {
    messages: [{ role: 'user', content: { type: 'text', text: `Draft a professional message to ${user ? user.name : `User ${userId}`} about: ${topic}` } }],
  };
});

// ─── Helpers ─────────────────────────────────────────────────
function simulateDelay(max = 200) {
  return new Promise(resolve => setTimeout(resolve, Math.random() * max + 20));
}

const firstNames = ['Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Quinn', 'Avery', 'Harper', 'Sage'];
const lastNames = ['Garcia', 'Kim', 'Patel', 'Chen', 'Lopez', 'Nguyen', 'Anderson', 'Martinez', 'Lee', 'Wilson'];
function randomName() { return `${firstNames[Math.floor(Math.random() * firstNames.length)]} ${lastNames[Math.floor(Math.random() * lastNames.length)]}`; }

const words = ['alpha', 'beta', 'gamma', 'delta', 'omega', 'nova', 'flux', 'core', 'nexus', 'pulse', 'vibe', 'edge'];
function randomWord() { return words[Math.floor(Math.random() * words.length)]; }

// ─── HTTP Server ─────────────────────────────────────────────
const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
await mcpServer.connect(transport);

const httpServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, mcp-session-id, mcp-protocol-version');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.url === '/mcp' || req.url === '/mcp/') {
    transport.handleRequest(req, res);
  } else if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', server: 'wireflow-demo-mcp', port: PORT }));
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

httpServer.listen(PORT, () => {
  console.log('');
  console.log('=== Wireflow MCP Demo Server ===');
  console.log('');
  console.log(`  MCP Endpoint: http://localhost:${PORT}/mcp`);
  console.log(`  Health Check: http://localhost:${PORT}/health`);
  console.log('');
  console.log('  Tools (11):');
  console.log('    - list_users, get_user, create_user');
  console.log('    - list_todos, create_todo, complete_todo');
  console.log('    - get_system_metrics, get_logs, run_health_check');
  console.log('    - generate_random_data, calculate');
  console.log('');
  console.log('  Resources (4):');
  console.log('    - demo://users, demo://todos');
  console.log('    - demo://server-info, demo://logs');
  console.log('');
  console.log('  Prompts (3):');
  console.log('    - summarize_todos, analyze_metrics, draft_message');
  console.log('');
  console.log('  Use in Wireflow MCP Explorer:');
  console.log(`    Name: Demo Server`);
  console.log(`    Transport: HTTP`);
  console.log(`    URL: http://localhost:${PORT}/mcp`);
  console.log('');

  // Generate periodic logs
  setInterval(() => {
    const msgs = [
      'Heartbeat check OK', 'Request processed in 45ms', 'Cache refreshed',
      'Incoming webhook received', 'Batch job processing 150 items',
      'Connection pool: 12/50 active', 'Garbage collection: 8ms',
    ];
    const levels = ['info', 'info', 'info', 'warn'];
    addLog(levels[Math.floor(Math.random() * levels.length)], msgs[Math.floor(Math.random() * msgs.length)]);
  }, 5000);
});
