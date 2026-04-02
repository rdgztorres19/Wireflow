const { makeRequest } = require('./shared');

const GATEWAY = 'http://localhost:9089';

const scenarios = [
  // ─── Normal CRUD operations ─────────────────────────
  { name: 'List users', fn: () => makeRequest(`${GATEWAY}/api/v2/users`) },
  { name: 'List users filtered', fn: () => makeRequest(`${GATEWAY}/api/v2/users?role=admin&limit=10`) },
  { name: 'Get user 1', fn: () => makeRequest(`${GATEWAY}/api/v2/users/1`) },
  { name: 'Get user 2', fn: () => makeRequest(`${GATEWAY}/api/v2/users/2`) },
  { name: 'Get user 3', fn: () => makeRequest(`${GATEWAY}/api/v2/users/3`) },
  { name: 'Get nonexistent user', fn: () => makeRequest(`${GATEWAY}/api/v2/users/999`) },  // 404
  { name: 'List orders', fn: () => makeRequest(`${GATEWAY}/api/v2/orders`) },
  { name: 'List orders for user 1', fn: () => makeRequest(`${GATEWAY}/api/v2/orders?userId=1`) },
  { name: 'Get order 1', fn: () => makeRequest(`${GATEWAY}/api/v2/orders/ord-1`) },
  { name: 'Get order stats', fn: () => makeRequest(`${GATEWAY}/api/v2/orders/stats`) },
  { name: 'Dashboard aggregate', fn: () => makeRequest(`${GATEWAY}/api/v2/dashboard`) },
  { name: 'Health check', fn: () => makeRequest(`${GATEWAY}/api/v2/health`) },

  // ─── Create operations ──────────────────────────────
  { name: 'Create user', fn: () => makeRequest(`${GATEWAY}/api/v2/users`, {
    method: 'POST',
    body: { name: `User ${Date.now()}`, email: `user${Date.now()}@test.com`, role: 'user' },
  })},
  { name: 'Create user (missing fields)', fn: () => makeRequest(`${GATEWAY}/api/v2/users`, {
    method: 'POST', body: { name: 'Incomplete' },  // 400 - missing email
  })},
  { name: 'Create order', fn: () => makeRequest(`${GATEWAY}/api/v2/orders`, {
    method: 'POST',
    body: {
      userId: ['1', '2', '3'][Math.floor(Math.random() * 3)],
      items: [{ productId: `p${Math.floor(Math.random() * 100)}`, name: 'Test Product', quantity: Math.ceil(Math.random() * 5), price: Math.round(Math.random() * 200 * 100) / 100 }],
      shippingAddress: { street: '789 Test St', city: 'Testville', state: 'TX', zip: '75001', country: 'US' },
    },
  })},
  { name: 'Create order (bad user)', fn: () => makeRequest(`${GATEWAY}/api/v2/orders`, {
    method: 'POST', body: { userId: 'nonexistent', items: [{ productId: 'p1', name: 'X', quantity: 1, price: 10 }] },  // 422
  })},

  // ─── Update operations ──────────────────────────────
  { name: 'Update user', fn: () => makeRequest(`${GATEWAY}/api/v2/users/2`, {
    method: 'PUT', body: { name: 'Bob Updated', email: 'bob@example.com' },
  })},

  // ─── Edge cases ─────────────────────────────────────
  { name: 'Invalid route', fn: () => makeRequest(`${GATEWAY}/api/v2/nonexistent`) },  // 404
  { name: 'Users with large query', fn: () => makeRequest(`${GATEWAY}/api/v2/users?fields=id,name,email,role,avatar,metadata,createdAt&role=user&limit=100`) },
];

// ─── Traffic patterns ─────────────────────────────────
let phase = 'low';    // 'low' | 'ramp' | 'high' | 'burst' | 'errors'
let phaseStart = Date.now();
let requestCount = 0;

function getInterval() {
  const elapsed = (Date.now() - phaseStart) / 1000;

  switch (phase) {
    case 'low':
      // First 2 minutes: 1 request every 2-5 seconds
      if (elapsed > 120) { phase = 'ramp'; phaseStart = Date.now(); console.log('\n[traffic] Phase: RAMP UP'); }
      return 2000 + Math.random() * 3000;

    case 'ramp':
      // Next 2 minutes: gradually increase to 1 req/sec
      if (elapsed > 120) { phase = 'high'; phaseStart = Date.now(); console.log('\n[traffic] Phase: HIGH TRAFFIC'); }
      const rampFactor = Math.max(0.3, 1 - elapsed / 120);
      return 500 + Math.random() * 1500 * rampFactor;

    case 'high':
      // 3 minutes of high traffic: 2-5 req/sec
      if (elapsed > 180) { phase = 'burst'; phaseStart = Date.now(); console.log('\n[traffic] Phase: BURST + ERRORS'); }
      return 200 + Math.random() * 500;

    case 'burst':
      // 1 minute of bursts with errors
      if (elapsed > 60) { phase = 'low'; phaseStart = Date.now(); console.log('\n[traffic] Phase: LOW (cycle restart)'); }
      // Enable failure mode on user-service for 30 seconds
      if (elapsed < 30 && elapsed > 5) {
        makeRequest('http://localhost:9090/admin/failure-mode', { method: 'POST', body: { enabled: true } }).catch(() => {});
      } else {
        makeRequest('http://localhost:9090/admin/failure-mode', { method: 'POST', body: { enabled: false } }).catch(() => {});
      }
      return 100 + Math.random() * 300;

    default:
      return 1000;
  }
}

async function tick() {
  const scenario = scenarios[Math.floor(Math.random() * scenarios.length)];
  requestCount++;

  try {
    const result = await scenario.fn();
    const status = result.status;
    const icon = status >= 500 ? '!!' : status >= 400 ? '!' : '.';
    process.stdout.write(icon);
    if (requestCount % 50 === 0) console.log(` [${requestCount} reqs, phase: ${phase}]`);
  } catch (err) {
    process.stdout.write('X');
  }

  setTimeout(tick, getInterval());
}

console.log('[traffic] Starting traffic generator');
console.log('[traffic] Phase: LOW (warm-up)');
console.log('[traffic] Cycle: low (2min) -> ramp (2min) -> high (3min) -> burst+errors (1min) -> repeat');
console.log('[traffic] Targeting: http://localhost:9089');
console.log('');

// Wait 2 seconds for services to start, then begin
setTimeout(tick, 2000);
