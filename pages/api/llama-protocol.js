import { fetchProtocolTVL } from "../../lib/providers/llama";
import { normalizeError } from "../../lib/errors";

export default async function handler(req, res) {
  const { slug } = req.query;
  if (!slug || Array.isArray(slug)) {
    return res.status(400).json({ ok: false, error: { message: "Missing or invalid ?slug= parameter" } });
  }
  try {
    const { data, cached } = await fetchProtocolTVL(slug);
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json({ ok: true, data, cached });
  } catch (err) {
    const e = normalizeError(err, "defillama-protocol");
    return res.status(e.status || 502).json({ ok: false, error: e });
  }
}
