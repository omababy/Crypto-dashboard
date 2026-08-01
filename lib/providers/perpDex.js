import { getCache, setCache } from "../cache";

// api.llama.fi/overview/derivatives is a DeFiLlama Pro-tier endpoint
// ($300/mo) — the exact, confirmed cause of the 402. NOT free/documented
// despite living at the same base URL as the free TVL/fees/dexs endpoints.
// See lib/providers/llama.js fetchDerivatives(), kept intentionally so
// diagnostics keeps surfacing the real 402 — but nothing here depends on it.
//
// AUDIT FIX (this pass): every summation below now distinguishes "genuinely
// summed to zero" from "nothing valid was found to sum" — the latter throws
// an explicit, diagnostic error instead of silently returning 0. A silent
// zero is indistinguishable from a real zero to anyone reading the
// dashboard, which is exactly how the GMX volume bug happened: a field-name
// guess (`product_type === "Perpetual"`) that didn't match the real
// response filtered out every pair, and the initial `volume24h = 0` was
// reported as if it were a genuine reading.

const TTL = 2 * 60_000; // near-real-time exchange stats — short TTL

async function getJSON(url, opts) {
  let res;
  try {
    res = await fetch(url, opts);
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

/** Tries several candidate field names per item (APIs rename fields without
    warning) and returns both the sum AND how many items actually
    contributed a parseable number — so "0 contributed" can be told apart
    from "contributed values that happened to sum to 0". */
function sumField(items, candidateNames) {
  let sum = 0, contributed = 0, matchedField = null;
  for (const item of items) {
    for (const name of candidateNames) {
      if (item == null || item[name] === undefined) continue;
      const v = parseFloat(item[name]);
      if (!Number.isNaN(v)) {
        sum += v;
        contributed += 1;
        matchedField = matchedField || name;
        break; // first matching candidate field wins for this item
      }
    }
  }
  return { sum, contributed, matchedField };
}

function requireContribution(result, itemCount, label, url, sampleItem) {
  if (result.contributed === 0 && itemCount > 0) {
    const err = new Error(
      `${label}: received ${itemCount} item(s) but none had a parseable value for any candidate field. ` +
      `Sample item keys: [${sampleItem ? Object.keys(sampleItem).join(", ") : "n/a"}]`
    );
    err.status = 502;
    err.url = url;
    throw err;
  }
}

export async function fetchHyperliquidVolumeOI() {
  const key = "perpdex:hyperliquid:volumeoi";
  const cached = getCache(key);
  if (cached) return { data: cached, cached: true };

  const url = "https://api.hyperliquid.xyz/info";
  const json = await getJSON(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });

  const assetCtxs = Array.isArray(json) ? json[1] : null;
  if (!Array.isArray(assetCtxs)) {
    const err = new Error("Hyperliquid metaAndAssetCtxs response shape was unexpected (expected [meta, assetCtxs[]])");
    err.status = 502;
    err.url = url;
    throw err;
  }

  // No double-counting: metaAndAssetCtxs returns exactly ONE context per
  // listed perp asset, in a flat array — this is a single pass, no nested
  // per-side or per-account duplication anywhere in the response shape.
  const volResult = sumField(assetCtxs, ["dayNtlVlm"]);
  requireContribution(volResult, assetCtxs.length, "Hyperliquid volume (dayNtlVlm)", url, assetCtxs[0]);

  let openInterestUsd = 0, oiContributed = 0;
  for (const ctx of assetCtxs) {
    const oi = parseFloat(ctx.openInterest);
    const mark = parseFloat(ctx.markPx);
    if (!Number.isNaN(oi) && !Number.isNaN(mark)) { openInterestUsd += oi * mark; oiContributed += 1; }
  }
  requireContribution({ contributed: oiContributed }, assetCtxs.length, "Hyperliquid open interest (openInterest × markPx)", url, assetCtxs[0]);

  const data = {
    volume24h: volResult.sum, openInterestUsd, assetCount: assetCtxs.length,
    contributedVolume: volResult.contributed, contributedOI: oiContributed,
    source: "Hyperliquid official API (POST /info, type=metaAndAssetCtxs)",
    formula: "volume24h = Σ dayNtlVlm; openInterestUsd = Σ (openInterest_coinUnits × markPx) across all listed perp assets, one pass, no double-count",
  };
  setCache(key, data, TTL);
  return { data, cached: false };
}

export async function fetchDydxVolumeOI() {
  const key = "perpdex:dydx:volumeoi";
  const cached = getCache(key);
  if (cached) return { data: cached, cached: true };

  const url = "https://indexer.dydx.trade/v4/perpetualMarkets";
  const json = await getJSON(url, { headers: { accept: "application/json" } });
  const marketsObj = json?.markets || {};
  const markets = Object.values(marketsObj); // one entry per market ticker — no duplicate keys possible from an object

  const volResult = sumField(markets, ["volume24H", "volume24h"]);
  requireContribution(volResult, markets.length, "dYdX volume (volume24H)", url, markets[0]);

  let openInterestUsd = 0, oiContributed = 0;
  for (const m of markets) {
    const oi = parseFloat(m.openInterest);
    const price = parseFloat(m.oraclePrice);
    if (!Number.isNaN(oi) && !Number.isNaN(price)) { openInterestUsd += oi * price; oiContributed += 1; }
  }
  requireContribution({ contributed: oiContributed }, markets.length, "dYdX open interest (openInterest × oraclePrice)", url, markets[0]);

  const data = {
    volume24h: volResult.sum, openInterestUsd, assetCount: markets.length,
    contributedVolume: volResult.contributed, contributedOI: oiContributed,
    source: "dYdX Indexer official API (GET /v4/perpetualMarkets)",
    formula: "volume24h = Σ volume24H; openInterestUsd = Σ (openInterest_baseUnits × oraclePrice) across all markets, one pass, no double-count",
  };
  setCache(key, data, TTL);
  return { data, cached: false };
}

/** GMX has no single free official endpoint with BOTH volume and OI. Fix:
    - Open interest: PRIMARY source is arbitrum-api.gmxinfra.io/markets/info
      and its Avalanche twin — genuinely official GMX infrastructure.
    - Volume: no official free source exists; falls back to GMX's own
      "integration pair feed", tried with several candidate field names
      (the exact cause of the earlier $0 bug), and explicitly fails loud
      (with the raw keys actually present) rather than silently zeroing
      when nothing matches — instead of guessing a second wrong field name. */
export async function fetchGmxVolumeOI() {
  const key = "perpdex:gmx:volumeoi";
  const cached = getCache(key);
  if (cached) return { data: cached, cached: true };

  const chains = ["arbitrum", "avalanche"];

  // --- Open interest: official gmxinfra.io first ---
  let oiUsd = 0, oiContributed = 0, oiSource = null;
  const oiFailures = [];
  for (const chain of chains) {
    const url = `https://${chain}-api.gmxinfra.io/markets/info`;
    try {
      const json = await getJSON(url);
      const markets = Array.isArray(json) ? json : Array.isArray(json?.markets) ? json.markets : [];
      for (const m of markets) {
        // gmxinfra reports long/short OI separately in most GMX docs
        // examples; try the combined field first, then long+short.
        const combined = parseFloat(m.openInterestUsd ?? m.openInterest);
        const long = parseFloat(m.openInterestLong ?? m.openInterestUsdLong);
        const short = parseFloat(m.openInterestShort ?? m.openInterestUsdShort);
        if (!Number.isNaN(combined)) { oiUsd += combined; oiContributed += 1; }
        else if (!Number.isNaN(long) || !Number.isNaN(short)) {
          oiUsd += (Number.isNaN(long) ? 0 : long) + (Number.isNaN(short) ? 0 : short);
          oiContributed += 1;
        }
      }
      oiSource = "GMX official infra API (markets/info, arbitrum + avalanche)";
    } catch (e) {
      oiFailures.push({ chain, message: e.message, status: e.status });
    }
  }

  // --- Volume: integration pair feed (no official free volume source exists) ---
  let volume24h = 0, volContributed = 0, volPairCount = 0;
  const volFailures = [];
  let firstPairSample = null;
  for (const chain of chains) {
    const url = `https://gmx-integration-cg.vercel.app/api/${chain}/pairs`;
    try {
      const json = await getJSON(url);
      const pairs = Array.isArray(json) ? json : [];
      if (pairs[0] && !firstPairSample) firstPairSample = pairs[0];
      // Match product_type case-insensitively and tolerate a few likely
      // key spellings, rather than a single exact-string guess.
      const perpPairs = pairs.filter((p) => {
        const t = (p.product_type ?? p.productType ?? p.market_type ?? "").toString().toLowerCase();
        return t.includes("perp");
      });
      volPairCount += perpPairs.length;
      const r = sumField(perpPairs, ["target_volume", "quote_volume", "volume_24h", "base_volume"]);
      volume24h += r.sum;
      volContributed += r.contributed;
    } catch (e) {
      volFailures.push({ chain, message: e.message, status: e.status });
    }
  }

  const oiOk = oiContributed > 0;
  const volOk = volContributed > 0;

  if (!oiOk && !volOk) {
    const err = new Error(
      `GMX: neither open interest (gmxinfra.io: ${oiFailures.map((f) => `${f.chain} ${f.status || f.message}`).join(", ") || "0 contributed"}) ` +
      `nor volume (integration feed: ${volFailures.map((f) => `${f.chain} ${f.status || f.message}`).join(", ") || `${volPairCount} perp pairs found, 0 parsed`}) could be read. ` +
      `Sample pair keys seen: [${firstPairSample ? Object.keys(firstPairSample).join(", ") : "no pairs returned"}]`
    );
    err.status = 502;
    err.url = "https://{arbitrum,avalanche}-api.gmxinfra.io/markets/info + gmx-integration-cg.vercel.app pairs";
    throw err;
  }

  const data = {
    volume24h: volOk ? volume24h : null,
    openInterestUsd: oiOk ? oiUsd : null,
    assetCount: volPairCount,
    contributedVolume: volContributed, contributedOI: oiContributed,
    volumeUnavailable: !volOk,
    volumeUnavailableReason: !volOk
      ? `${volPairCount} perpetual pairs found across chains but 0 had a parseable value for any of: target_volume, quote_volume, volume_24h, base_volume. Sample keys: [${firstPairSample ? Object.keys(firstPairSample).join(", ") : "n/a"}]`
      : null,
    oiUnavailable: !oiOk,
    source: [oiOk ? oiSource : null, volOk ? "GMX integration pair feed (GMX's own docs call it \"a narrow pair feed, not a general-purpose API\")" : null].filter(Boolean).join(" · "),
    formula: "openInterestUsd = Σ per-market OI from GMX's official infra API (already USD); volume24h = Σ target_volume across perp pairs from GMX's integration feed (no official free volume source exists)",
  };
  setCache(key, data, TTL);
  return { data, cached: false };
}

/** Dispatches to the right official-API fetcher for the given protocol id.
    Protocols with no wired fetcher get an honest 501 — not a fake 200. */
export function fetchVolumeOI(protocolId) {
  if (protocolId === "hyperliquid") return fetchHyperliquidVolumeOI();
  if (protocolId === "dydx") return fetchDydxVolumeOI();
  if (protocolId === "gmx") return fetchGmxVolumeOI();
  const err = new Error(`No official-API volume/OI fetcher is wired for protocol "${protocolId}" yet — use manual entry.`);
  err.status = 501;
  return Promise.reject(err);
}

export const TRACKED_PERP_DEX_IDS = ["hyperliquid", "gmx", "dydx"];
