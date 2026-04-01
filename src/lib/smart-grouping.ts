/**
 * Smart endpoint grouping: replaces dynamic path segments with placeholders.
 * /api/users/123 -> /api/users/{id}
 * /api/orders/abc-def-123/items/456 -> /api/orders/{id}/items/{id}
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_RE = /^\d+$/;
const MONGO_ID_RE = /^[0-9a-f]{24}$/i;
const SHORT_ID_RE = /^[0-9a-zA-Z_-]{6,}$/; // base64-like IDs

export function normalizeEndpoint(path: string): string {
  const segments = path.split('/');
  return segments
    .map((seg) => {
      if (!seg) return seg;
      if (NUMERIC_RE.test(seg)) return '{id}';
      if (UUID_RE.test(seg)) return '{id}';
      if (MONGO_ID_RE.test(seg)) return '{id}';
      // Only replace long alphanumeric segments that look like IDs (not short words like "api", "v2")
      if (seg.length >= 10 && SHORT_ID_RE.test(seg)) return '{id}';
      return seg;
    })
    .join('/');
}

/**
 * Check if a path matches a normalized pattern.
 */
export function pathMatchesPattern(path: string, pattern: string): boolean {
  const pathSegs = path.split('/');
  const patternSegs = pattern.split('/');
  if (pathSegs.length !== patternSegs.length) return false;
  return patternSegs.every((ps, i) => ps === '{id}' || ps === pathSegs[i]);
}
