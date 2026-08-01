import { getHistory, appendSnapshot, historyStoreConfigured } from "../../lib/providers/history-store";

export default async function handler(req, res) {
  if (!historyStoreConfigured) {
    return res.status(200).json({ ok: true, configured: false, data: null });
  }
  const { key } = req.query;
  if (!key || Array.isArray(key)) {
    return res.status(400).json({ ok: false, error: { message: "Missing or invalid ?key=" } });
  }

  try {
    if (req.method === "GET") {
      const data = await getHistory(key);
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ ok: true, configured: true, data });
    }
    if (req.method === "POST") {
      const { entry } = req.body || {};
      if (!entry || typeof entry.date !== "string" || typeof entry.v !== "number") {
        return res.status(400).json({ ok: false, error: { message: "Body must be { entry: { date: string, v: number } }" } });
      }
      const data = await appendSnapshot(key, entry);
      return res.status(200).json({ ok: true, configured: true, data });
    }
    return res.status(405).json({ ok: false, error: { message: "Use GET or POST" } });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: { message: err.message, status: err.status, body: err.body } });
  }
}
