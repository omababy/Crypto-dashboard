import { fetchVolumeOI } from "../../lib/providers/perpDex";
import { normalizeError } from "../../lib/errors";

export default async function handler(req, res) {
  const { protocolId } = req.query;
  if (!protocolId || Array.isArray(protocolId)) {
    return res.status(400).json({ ok: false, error: { message: "Missing or invalid ?protocolId=" } });
  }
  try {
    const { data, cached } = await fetchVolumeOI(protocolId);
    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json({ ok: true, data, cached });
  } catch (err) {
    const e = normalizeError(err, "perpdex-volume-oi");
    return res.status(e.status || 502).json({ ok: false, error: e });
  }
}
