// Best-effort in-memory cache. On Vercel, serverless functions can be
// reused across requests while a lambda instance stays warm, but there is
// NO guarantee of this and NO sharing across concurrent instances or
// regions. Treat this purely as "reduces load most of the time" — the
// durable cache layer is the Cache-Control headers set in each API route,
// which Vercel's edge network actually respects and shares globally.

const store = new Map();

export function getCache(key) {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) {
    store.delete(key);
    return null;
  }
  return hit.value;
}

export function setCache(key, value, ttlMs) {
  store.set(key, { value, expires: Date.now() + ttlMs });
}
