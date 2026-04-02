const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const { correlationMiddleware, rateLimitMiddleware, logMiddleware, makeRequest } = require('./shared');

const app = express();
const PORT = 9091;

app.use(cors());
app.use(express.json());
app.use(correlationMiddleware);
app.use(logMiddleware('order-service'));
app.use(rateLimitMiddleware(50, 60000)); // Tighter rate limit

// ─── In-memory database ─────────────────────────────
const orders = [
  { id: 'ord-1', userId: '1', items: [{ productId: 'p1', name: 'Laptop Pro', quantity: 1, price: 1299.99 }, { productId: 'p2', name: 'USB-C Hub', quantity: 2, price: 49.99 }], status: 'delivered', total: 1399.97, shippingAddress: { street: '123 Main St', city: 'New York', state: 'NY', zip: '10001', country: 'US' }, createdAt: '2026-03-15T10:00:00Z', updatedAt: '2026-03-20T14:00:00Z' },
  { id: 'ord-2', userId: '2', items: [{ productId: 'p3', name: 'Mechanical Keyboard', quantity: 1, price: 159.99 }], status: 'shipped', total: 159.99, shippingAddress: { street: '456 Oak Ave', city: 'Madrid', state: 'Madrid', zip: '28001', country: 'ES' }, createdAt: '2026-03-28T08:00:00Z', updatedAt: '2026-03-29T12:00:00Z' },
  { id: 'ord-3', userId: '1', items: [{ productId: 'p4', name: 'Monitor 4K', quantity: 1, price: 599.99 }, { productId: 'p5', name: 'Monitor Arm', quantity: 1, price: 89.99 }, { productId: 'p6', name: 'HDMI Cable', quantity: 3, price: 12.99 }], status: 'processing', total: 728.95, shippingAddress: { street: '123 Main St', city: 'New York', state: 'NY', zip: '10001', country: 'US' }, createdAt: '2026-03-30T16:00:00Z', updatedAt: '2026-03-30T16:00:00Z' },
];

// ─── Routes ──────────────────────────────────────────

// GET /orders - list orders (calls user-service to enrich with user name)
app.get('/orders', async (req, res) => {
  try {
    const { userId, status, limit } = req.query;
    let result = [...orders];

    if (userId) result = result.filter(o => o.userId === userId);
    if (status) result = result.filter(o => o.status === status);
    if (limit) result = result.slice(0, parseInt(limit));

    // Enrich with user data - THIS CALLS USER-SERVICE
    const enriched = await Promise.all(result.map(async (order) => {
      try {
        const userResp = await makeRequest(`http://localhost:9090/users/${order.userId}?fields=name,email`, {
          headers: { 'x-correlation-id': req.correlationId },
        });
        return { ...order, user: userResp.status === 200 ? { name: userResp.body.name, email: userResp.body.email } : null };
      } catch {
        return { ...order, user: null };
      }
    }));

    // Simulate variable response times
    const delay = 20 + Math.random() * 80;
    setTimeout(() => res.json({ orders: enriched, total: enriched.length }), delay);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders', details: err.message });
  }
});

// GET /orders/:id - get single order (calls user-service)
app.get('/orders/:id', async (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found', orderId: req.params.id });

  try {
    // Validate user still exists
    const userResp = await makeRequest(`http://localhost:9090/users/${order.userId}/validate`, {
      headers: { 'x-correlation-id': req.correlationId },
    });
    res.json({ ...order, userValid: userResp.body?.valid || false });
  } catch {
    res.json({ ...order, userValid: false, userError: 'Could not validate user' });
  }
});

// POST /orders - create order (validates user first)
app.post('/orders', async (req, res) => {
  const { userId, items, shippingAddress } = req.body;
  if (!userId || !items || !items.length) {
    return res.status(400).json({ error: 'userId and items are required' });
  }

  try {
    // Step 1: Validate user exists - CALLS USER-SERVICE
    const userResp = await makeRequest(`http://localhost:9090/users/${userId}/validate`, {
      headers: { 'x-correlation-id': req.correlationId },
    });

    if (userResp.status !== 200 || !userResp.body?.valid) {
      return res.status(422).json({ error: 'Invalid user', userId, validation: userResp.body });
    }

    // Step 2: Create the order
    const total = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const newOrder = {
      id: `ord-${uuidv4().slice(0, 8)}`,
      userId,
      items,
      status: 'pending',
      total: Math.round(total * 100) / 100,
      shippingAddress: shippingAddress || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    orders.push(newOrder);

    // Simulate processing delay
    const delay = 50 + Math.random() * 200;
    setTimeout(() => res.status(201).json(newOrder), delay);
  } catch (err) {
    res.status(502).json({ error: 'User service unavailable', details: err.message });
  }
});

// PUT /orders/:id/status - update order status
app.put('/orders/:id/status', (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const { status } = req.body;
  const validTransitions = { pending: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [] };

  if (!validTransitions[order.status]?.includes(status)) {
    return res.status(422).json({ error: `Cannot transition from ${order.status} to ${status}`, validTransitions: validTransitions[order.status] });
  }

  order.status = status;
  order.updatedAt = new Date().toISOString();
  res.json(order);
});

// GET /orders/stats - order statistics (large response)
app.get('/orders/stats', (req, res) => {
  const stats = {
    totalOrders: orders.length,
    totalRevenue: orders.reduce((sum, o) => sum + o.total, 0),
    byStatus: {},
    byUser: {},
    topProducts: {},
    avgOrderValue: 0,
    recentOrders: orders.slice(-5),
    dailyRevenue: Array.from({ length: 30 }, (_, i) => ({
      date: new Date(Date.now() - i * 86400000).toISOString().slice(0, 10),
      revenue: Math.round(Math.random() * 5000 * 100) / 100,
      orders: Math.floor(Math.random() * 20),
    })),
  };

  for (const order of orders) {
    stats.byStatus[order.status] = (stats.byStatus[order.status] || 0) + 1;
    stats.byUser[order.userId] = (stats.byUser[order.userId] || 0) + 1;
    for (const item of order.items) {
      stats.topProducts[item.name] = (stats.topProducts[item.name] || 0) + item.quantity;
    }
  }
  stats.avgOrderValue = Math.round((stats.totalRevenue / orders.length) * 100) / 100;

  res.json(stats);
});

// GET /health
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'order-service', uptime: process.uptime(), orderCount: orders.length });
});

app.listen(PORT, () => console.log(`[order-service] Running on http://localhost:${PORT}`));
