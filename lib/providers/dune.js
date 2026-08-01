import { getCache, setCache } from "../cache";

// Dune's API requires a key (DUNE_API_KEY) and each query execution/result
// pull costs credits on the free tier. Per the requirement to "refresh no
// more than necessary", results are cached for 6 hours here — active
// trader counts don't meaningfully change faster than that for this use
// case, and this keeps a dashboard with a handful of users comfortably
// inside Dune's free credit allowance.
//
// HONESTY NOTE: this file provides the *pipe* — a working, cacheable Dune
// query-results client. It does NOT ship pre-built query IDs for
// Hyperliquid/GMX/dYdX unique-trader counts, because fabricating a query ID
// that hasn't been verified to return the right thing would silently
// produce confidently-wrong "Live" numbers, which is worse than the
// current manual-entry state. Real query IDs need to be supplied via each
// protocol's `duneQueryIds` field in lib/registry/protocols.js (e.g.
// { dailyActiveTraders: 1234567, activeTraders7d: 1234568, ... }) once
// verified against Dune directly. Until then this returns a clear
// "not_configured" result rather than a fake success.

const TTL = 6 * 60 * 60 * 1000; // 6 hours

export async function executeDuneQuery(queryId) {
  if (!queryId) {
    const err = new Error("No Dune query ID configured for this metric/protocol.");
    err.status = 501; // not implemented — distinct from a real Dune failure
    throw err;
  }
  if (!process.env.DUNE_API_KEY) {
    const err = new Error("DUNE_API_KEY is not set — Dune-sourced metrics will stay manual until it is configured.");
    err.status = 501;
    throw err;
  }

  const cacheKey = `dune:${queryId}`;
  const cached = getCache(cacheKey);
  if (cached) return { data: cached, cached: true };

  const url = `https://api.dune.com/api/v1/query/${queryId}/results/latest`;
  let res;
  try {
    res = await fetch(url, { headers: { "X-Dune-API-Key": process.env.DUNE_API_KEY } });
  } catch (e) {
    const err = new Error(`Network error reaching Dune: ${e.message}`);
    err.status = 0;
    err.url = url;
    throw err;
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`Dune responded ${res.status}`);
    err.status = res.status;
    err.url = url;
    err.body = body.slice(0, 500);
    throw err;
  }
  const json = await res.json();
  const rows = json?.result?.rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    const err = new Error("Dune query returned no rows");
    err.status = 502;
    err.url = url;
    throw err;
  }
  const data = { rows, executedAt: json?.execution_ended_at || null };
  setCache(cacheKey, data, TTL);
  return { data, cached: false };
}

/** Pulls a single numeric value out of the first row's first matching
    column — Dune query result columns are named by whoever wrote the SQL,
    so this tries a few likely candidate names rather than assuming one. */
export function extractCount(duneResult, candidateColumns = ["unique_traders", "active_traders", "count", "traders"]) {
  const row = duneResult?.rows?.[0];
  if (!row) return null;
  for (const col of candidateColumns) {
    if (row[col] !== undefined && row[col] !== null) {
      const n = Number(row[col]);
      if (!Number.isNaN(n)) return n;
    }
  }
  return null;
}
