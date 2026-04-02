const { v4: uuidv4 } = require('uuid');

// Middleware: propagate or generate correlation ID
function correlationMiddleware(req, res, next) {
  const correlationId = req.headers['x-correlation-id'] || req.headers['x-request-id'] || uuidv4();
  req.correlationId = correlationId;
  res.setHeader('x-correlation-id', correlationId);
  res.setHeader('x-request-id', correlationId);
  next();
}

// Middleware: fake rate limiting
function rateLimitMiddleware(limit = 100, windowMs = 60000) {
  let requestCount = 0;
  let windowStart = Date.now();

  return (req, res, next) => {
    const now = Date.now();
    if (now - windowStart > windowMs) {
      requestCount = 0;
      windowStart = now;
    }
    requestCount++;

    const remaining = Math.max(0, limit - requestCount);
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil((windowStart + windowMs) / 1000)));

    if (remaining === 0) {
      res.setHeader('Retry-After', String(Math.ceil((windowStart + windowMs - now) / 1000)));
      return res.status(429).json({ error: 'Rate limit exceeded', retryAfter: Math.ceil((windowStart + windowMs - now) / 1000) });
    }
    next();
  };
}

// Middleware: request logging
function logMiddleware(serviceName) {
  return (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`[${serviceName}] ${req.method} ${req.path} ${res.statusCode} ${duration}ms corr=${req.correlationId || '-'}`);
    });
    next();
  };
}

// Helper: make HTTP request with correlation ID forwarding
function makeRequest(url, options = {}) {
  const http = require('http');
  const { URL } = require('url');

  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const headers = { 'Content-Type': 'application/json', ...options.headers };

    const req = http.request({
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      method: options.method || 'GET',
      headers,
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, body });
        }
      });
    });

    req.on('error', reject);
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
}

module.exports = { correlationMiddleware, rateLimitMiddleware, logMiddleware, makeRequest };
