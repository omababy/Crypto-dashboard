import { getCache, setCache } from "../cache";

const BASE = "https://api.coingecko.com/api/v3";
const TTL_MS = 60_000; // 60s — price data goes stale fast, keep this short

export async function fetchCoin(id) {
  const cacheKey = `cg:coin:${id}`;
  const cached = getCache(cacheKey);
  if (cached) return { data: cached, cached: true };

  const headers = { accept: "application/json" };
  // Server-side only — this env var is never sent to the browser bundle.
  if (process.env.COINGECKO_API_KEY) {
    headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
  }

  const url =
    `${BASE}/coins/${encodeURIComponent(id)}` +
    `?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`;

  let res;
  try {
    res = await fetch(url, { headers });
  } catch (e) {
    const err = new Error(`Network error reaching CoinGecko: ${e.message}`);
    err.status = 0;
    err.url = url;
    throw err;
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`CoinGecko responded ${res.status}`);
    err.status = res.status;
    err.url = url;
    err.body = body.slice(0, 500);
    throw err;
  }

  const json = await res.json();
  const data = {
    id: json.id,
    name: json.name,
    image: json.image?.small ?? null,
    price: json.market_data?.current_price?.usd ?? null,
    marketCap: json.market_data?.market_cap?.usd ?? null,
    fdv: json.market_data?.fully_diluted_valuation?.usd ?? null,
    volume24h: json.market_data?.total_volume?.usd ?? null,
  };

  setCache(cacheKey, data, TTL_MS);
  return { data, cached: false };
}
