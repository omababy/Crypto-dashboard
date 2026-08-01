import { fetchDerivatives } from "../../lib/providers/llama";
import { normalizeError } from "../../lib/errors";

export default async function handler(req, res) {
  try {
    const { data, cached } = await fetchDerivatives();
    res.setHeader("Cache-Control", "s-maxage=180, stale-while-revalidate=600");
    return res.status(200).json({ ok: true, data, cached });
  } catch (err) {
    const e = normalizeError(err, "defillama-derivatives");
    return res.status(e.status || 502).json({ ok: false, error: e });
  }
}
