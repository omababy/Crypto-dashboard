// Persists daily snapshots (volume, OI, share, active traders, score) so
// 7D/30D history survives device changes instead of living only in one
// browser's localStorage. Uses Upstash Redis's REST API directly — no SDK
// needed, just fetch() with a bearer token, which keeps this dependency-free
// and works from any Next.js API route on Vercel.
//
// OPTIONAL: if UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN aren't set,
// every function here returns null/no-ops rather than throwing — the app
// falls back to localStorage-only history exactly as before. Free tier:
// https://upstash.com (no credit card required for the free plan at time
// of writing; verify current terms yourself before relying on it).

const BASE = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

export const historyStoreConfigured = !!(BASE && TOKEN);

async function redisCommand(parts) {
  if (!historyStoreConfigured) return null;
  const url = `${BASE}/${parts.map(encodeURIComponent).join("/")}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`Upstash Redis responded ${res.status}`);
    err.status = res.status;
    err.body = body.slice(0, 300);
    throw err;
  }
  const json = await res.json();
  return json.result;
}

/** Reads the full snapshot array for a key (e.g. "volume:gmx"). */
export async function getHistory(key) {
  if (!historyStoreConfigured) return null;
  const raw = await redisCommand(["get", `perpdex:history:${key}`]);
  if (!raw) return [];
  try { return JSON.parse(raw); } catch (e) { return []; }
}

/** Appends (or replaces same-day) a {date, v} snapshot, keeping the last 180. */
export async function appendSnapshot(key, entry) {
  if (!historyStoreConfigured) return null;
  const existing = (await getHistory(key)) || [];
  const withoutToday = existing.filter((e) => e.date !== entry.date);
  const next = [...withoutToday, entry].slice(-180);
  const body = JSON.stringify(next);
  const url = `${BASE}/set/${encodeURIComponent(`perpdex:history:${key}`)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "text/plain" },
    body,
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    const err = new Error(`Upstash Redis SET responded ${res.status}`);
    err.status = res.status;
    err.body = errBody.slice(0, 300);
    throw err;
  }
  return next;
}
