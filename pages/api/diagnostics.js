import { fetchCoin } from "../../lib/providers/coingecko";
import { fetchProtocolTVL, fetchFees, fetchDerivatives } from "../../lib/providers/llama";
import { fetchVolumeOI } from "../../lib/providers/perpDex";
import { fetchLendingSupplyBorrow } from "../../lib/providers/lending";
import { normalizeError } from "../../lib/errors";

async function check(name, fn) {
  const start = Date.now();
  try {
    const { cached } = await fn();
    return {
      source: name,
      ok: true,
      status: 200,
      cached: !!cached,
      latencyMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    const e = normalizeError(err, name);
    return {
      source: name,
      ok: false,
      status: e.status,
      cause: e.cause,
      message: e.message,
      url: e.url,
      body: e.body,
      latencyMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    };
  }
}

export default async function handler(req, res) {
  const sampleId = typeof req.query.id === "string" ? req.query.id : "gmx";
  const sampleSlug = typeof req.query.slug === "string" ? req.query.slug : "gmx";

  const results = await Promise.all([
    check("coingecko", () => fetchCoin(sampleId)),
    check("defillama-protocol", () => fetchProtocolTVL(sampleSlug)),
    check("defillama-fees", () => fetchFees(sampleSlug, "dailyFees")),
    check("defillama-revenue", () => fetchFees(sampleSlug, "dailyRevenue")),
    // Kept intentionally: this is a paid DeFiLlama endpoint (see
    // lib/providers/perpDex.js header comment). Nothing in the app uses its
    // data anymore, but diagnostics keeps checking it so the 402 stays
    // visible and honestly attributed, instead of quietly disappearing.
    check("defillama-derivatives (known paid endpoint)", () => fetchDerivatives()),
    check("official-perpdex-volume-oi", () => fetchVolumeOI(sampleId)),
    check("lending-supply-borrow", () => fetchLendingSupplyBorrow(sampleSlug)),
  ]);

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ok: true, checkedAt: new Date().toISOString(), results });
}
