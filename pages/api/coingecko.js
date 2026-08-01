import { fetchCoin } from "../../lib/providers/coingecko";
import { normalizeError } from "../../lib/errors";

export default async function handler(req, res) {
  const { id } = req.query;
  if (!id || Array.isArray(id)) {
    return res.status(400).json({ ok: false, error: { message: "Missing or invalid ?id= parameter" } });
  }
  try {
    const { data, cached } = await fetchCoin(id);
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json({ ok: true, data, cached });
  } catch (err) {
    const e = normalizeError(err, "coingecko");
    return res.status(e.status || 502).json({ ok: false, error: e });
  }
}
