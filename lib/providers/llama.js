import { getCache, setCache } from "../cache";

const TTL_TVL = 5 * 60_000;
const TTL_FEES = 5 * 60_000;
const TTL_DERIV = 3 * 60_000;

async function getJSON(url) {
  let res;
  try {
    res = await fetch(url, { headers: { accept: "application/json" } });
  } catch (e) {
    const err = new Error(`Network error reaching DeFiLlama: ${e.message}`);
    err.status = 0;
    err.url = url;
    throw err;
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`DeFiLlama responded ${res.status}`);
    err.status = res.status;
    err.url = url;
    err.body = body.slice(0, 500);
    throw err;
  }
  return res.json();
}

export async function fetchProtocolTVL(slug) {
  const key = `llama:tvl:${slug}`;
  const cached = getCache(key);
  if (cached) return { data: cached, cached: true };

  const url = `https://api.llama.fi/protocol/${encodeURIComponent(slug)}`;
  const json = await getJSON(url);
  const series = Array.isArray(json?.tvl)
    ? json.tvl.map((p) => ({ date: p.date, v: p.totalLiquidityUSD }))
    : null;

  if (!series) {
    const err = new Error(`DeFiLlama returned no "tvl" array for slug "${slug}" — the slug is likely wrong or the protocol isn't listed`);
    err.status = 404;
    err.url = url;
    throw err;
  }
  setCache(key, series, TTL_TVL);
  return { data: series, cached: false };
}

export async function fetchFees(slug, type) {
  const key = `llama:fees:${slug}:${type}`;
  const cached = getCache(key);
  if (cached) return { data: cached, cached: true };

  const url = `https://api.llama.fi/summary/fees/${encodeURIComponent(slug)}?dataType=${type}`;
  const json = await getJSON(url);
  const series = Array.isArray(json?.totalDataChart)
    ? json.totalDataChart.map((p) => ({ date: p[0], v: p[1] }))
    : null;

  if (!series) {
    const err = new Error(`DeFiLlama returned no chart data for "${slug}" (${type}) — check the fees slug matches the protocol's adapter name`);
    err.status = 404;
    err.url = url;
    throw err;
  }
  setCache(key, series, TTL_FEES);
  return { data: series, cached: false };
}

export async function fetchDerivatives() {
  const key = "llama:derivatives";
  const cached = getCache(key);
  if (cached) return { data: cached, cached: true };

  const url = "https://api.llama.fi/overview/derivatives?dataType=dailyVolume";
  const json = await getJSON(url);
  const list = Array.isArray(json?.protocols)
    ? json.protocols.map((p) => ({
        name: p.name,
        total24h: p.total24h ?? null,
        total7d: p.total7d ?? null,
        change_1d: p.change_1d ?? null,
        change_7d: p.change_7d ?? null,
        change_1m: p.change_1m ?? null,
      }))
    : null;

  if (!list) {
    const err = new Error("DeFiLlama derivatives overview returned no \"protocols\" array — the endpoint shape may have changed");
    err.status = 502;
    err.url = url;
    throw err;
  }
  setCache(key, list, TTL_DERIV);
  return { data: list, cached: false };
}
