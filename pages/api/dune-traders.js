import { executeDuneQuery, extractCount } from "../../lib/providers/dune";
import { PROTOCOLS } from "../../lib/registry/protocols";
import { normalizeError } from "../../lib/errors";

const METRIC_TO_QUERY_FIELD = {
  daily: "dailyActiveTraders",
  "7d": "activeTraders7d",
  "30d": "activeTraders30d",
};

export default async function handler(req, res) {
  const { protocolId, metric } = req.query;
  if (!protocolId || Array.isArray(protocolId) || !metric || Array.isArray(metric)) {
    return res.status(400).json({ ok: false, error: { message: "Missing or invalid ?protocolId= or ?metric= (use daily|7d|30d)" } });
  }
  const protocol = PROTOCOLS.find((p) => p.id === protocolId);
  const queryField = METRIC_TO_QUERY_FIELD[metric];
  if (!protocol || !queryField) {
    return res.status(400).json({ ok: false, error: { message: "Unknown protocol or metric" } });
  }
  const queryId = protocol.duneQueryIds?.[queryField];

  try {
    const { data, cached } = await executeDuneQuery(queryId);
    const value = extractCount(data);
    if (value === null) {
      return res.status(200).json({ ok: false, error: { source: "dune", status: 502, cause: "unparseable_result", message: "Dune query ran but no row matched a known column name for a trader count." } });
    }
    res.setHeader("Cache-Control", "s-maxage=21600, stale-while-revalidate=43200"); // 6h, matches the client-side TTL
    return res.status(200).json({ ok: true, data: { value, executedAt: data.executedAt }, cached });
  } catch (err) {
    const e = normalizeError(err, "dune");
    // 501 here specifically means "not configured", not "broken" — surfaced
    // as its own cause so the UI can say "not set up" rather than "failed".
    if (err.status === 501) e.cause = "not_configured";
    return res.status(e.status || 502).json({ ok: false, error: e });
  }
}
