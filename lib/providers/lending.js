import { getCache, setCache } from "../cache";

// SOURCE-PRIORITY NOTE FOR THIS TEMPLATE:
// 1. Official protocol API/subgraph — Aave, Morpho and Compound V3 each
//    have one (Morpho's is even a clean public GraphQL API). None are
//    integrated here yet; see each protocol's `notes` field in
//    lib/registry/protocols.js. Building and verifying three separate
//    subgraph/GraphQL integrations without the ability to test them
//    live is exactly the kind of unverified-guess that produced the GMX
//    zero-volume bug in the perp-DEX template — so this pass uses tier 2
//    (DeFiLlama) defensively instead of guessing at tier-1 schemas.
// 2. DeFiLlama's /protocol/{slug} — used here for TVL (confirmed free,
//    already working). DeFiLlama's own FAQ states lending TVL EXCLUDES
//    borrowed assets already re-lent — it is NOT the same thing as gross
//    "Total Supplied Assets". This fetcher tries several candidate field
//    names for a borrowed figure in the same response; if none resolve,
//    it honestly reports "borrowed unavailable" rather than assuming
//    TVL === Total Supplied, or assuming borrowed === 0.

const TTL = 5 * 60_000;

async function getJSON(url) {
  let res;
  try {
    res = await fetch(url, { headers: { accept: "application/json" } });
  } catch (e) {
    const err = new Error(`Network error reaching ${url}: ${e.message}`);
    err.status = 0;
    err.url = url;
    throw err;
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`${url} responded ${res.status}`);
    err.status = res.status;
    err.url = url;
    err.body = body.slice(0, 500);
    throw err;
  }
  return res.json();
}

/** Tries several plausible locations DeFiLlama might expose a borrowed
    figure for a lending protocol. Returns null (not 0) if nothing matches
    — an unmatched field must never be reported as a real zero. */
function extractBorrowed(json) {
  const candidates = [
    json?.borrowed,
    json?.currentBorrowed,
    json?.totalBorrowUsd,
    json?.raw?.borrowed,
  ];
  for (const c of candidates) {
    if (c === undefined || c === null) continue;
    if (typeof c === "number" && !Number.isNaN(c)) return c;
    if (Array.isArray(c) && c.length) {
      const last = c[c.length - 1];
      const v = last?.totalLiquidityUSD ?? last?.value ?? last;
      const n = parseFloat(v);
      if (!Number.isNaN(n)) return n;
    }
  }
  return null;
}

export async function fetchLendingSupplyBorrow(slug) {
  const key = `lending:supplyborrow:${slug}`;
  const cached = getCache(key);
  if (cached) return { data: cached, cached: true };

  const url = `https://api.llama.fi/protocol/${encodeURIComponent(slug)}`;
  const json = await getJSON(url);

  const tvlSeries = Array.isArray(json?.tvl) ? json.tvl.map((p) => ({ date: p.date, v: p.totalLiquidityUSD })) : null;
  if (!tvlSeries) {
    const err = new Error(`DeFiLlama returned no "tvl" array for lending slug "${slug}" — slug is likely wrong or protocol isn't listed`);
    err.status = 404;
    err.url = url;
    throw err;
  }
  const tvlNow = tvlSeries[tvlSeries.length - 1].v;
  const borrowed = extractBorrowed(json);

  // Chain concentration — genuinely available in the same response via
  // currentChainTvls, and doesn't require guessing at an unconfirmed field.
  let chainConcentration = null, topChain = null;
  if (json?.currentChainTvls && typeof json.currentChainTvls === "object") {
    const entries = Object.entries(json.currentChainTvls).filter(([k]) => !k.includes("-borrowed") && !k.includes("staking") && k !== "borrowed");
    const total = entries.reduce((s, [, v]) => s + (typeof v === "number" ? v : 0), 0);
    if (total > 0) {
      const sorted = entries.sort((a, b) => b[1] - a[1]);
      topChain = sorted[0][0];
      chainConcentration = (sorted[0][1] / total) * 100;
    }
  }

  const data = {
    tvlNow, tvlSeries,
    totalSupplied: borrowed !== null ? tvlNow + borrowed : null,
    totalSuppliedUnavailableReason: borrowed === null
      ? "DeFiLlama's response for this slug did not include a recognizable borrowed-assets field, so gross Total Supplied (TVL + Borrowed) can't be derived. Showing TVL (net-of-borrowed) only, distinctly labeled — not treated as Total Supplied."
      : null,
    borrowed,
    chainConcentration, topChain,
    source: "DeFiLlama (api.llama.fi/protocol) — TVL is net-of-borrowed per DeFiLlama's own definition, NOT gross Total Supplied",
  };
  setCache(key, data, TTL);
  return { data, cached: false };
}
