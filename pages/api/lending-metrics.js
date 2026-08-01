import { fetchLendingSupplyBorrow } from "../../lib/providers/lending";
import { normalizeError } from "../../lib/errors";

export default async function handler(req, res) {
  const { slug } = req.query;
  if (!slug || Array.isArray(slug)) {
    return res.status(400).json({ ok: false, error: { message: "Missing or invalid ?slug=" } });
  }
  try {
    const { data, cached } = await fetchLendingSupplyBorrow(slug);
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json({ ok: true, data, cached });
  } catch (err) {
    const e = normalizeError(err, "lending-supply-borrow");
    return res.status(e.status || 502).json({ ok: false, error: e });
  }
}
