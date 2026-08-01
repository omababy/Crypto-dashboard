import React, { useState, useCallback, useEffect } from "react";
import { RefreshCw, CheckCircle2, XCircle } from "lucide-react";

const COLORS = { ink: "#12161C", sub: "#6B7280", line: "#E6E8EB", green: "#137A4A", red: "#B3261E" };

export default function DiagnosticsPanel({ protocolId, protocolSlug, autoRun = true }) {
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [checkedAt, setCheckedAt] = useState(null);

  const run = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/diagnostics?id=${encodeURIComponent(protocolId)}&slug=${encodeURIComponent(protocolSlug)}`);
      const json = await res.json();
      setResults(json.results || null);
      setCheckedAt(json.checkedAt || new Date().toISOString());
    } catch (e) {
      setResults([{ source: "diagnostics-endpoint", ok: false, message: `Could not reach /api/diagnostics: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  }, [protocolId, protocolSlug]);

  useEffect(() => { if (autoRun) run(); }, [autoRun, run]);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <button onClick={run} className="flex items-center gap-1.5 text-xs font-medium border rounded-md px-2.5 py-1.5" style={{ borderColor: COLORS.line, color: COLORS.sub }}>
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Re-check now
        </button>
        {checkedAt && <span className="text-xs" style={{ color: COLORS.sub }}>Last checked {new Date(checkedAt).toLocaleTimeString()}</span>}
      </div>
      {!results && <p className="text-sm" style={{ color: COLORS.sub }}>Checking…</p>}
      {results && (
        <div className="flex flex-col divide-y" style={{ borderColor: COLORS.line }}>
          {results.map((r) => (
            <div key={r.source} className="py-2.5 flex items-start gap-2 text-sm">
              {r.ok ? <CheckCircle2 size={15} color={COLORS.green} /> : <XCircle size={15} color={COLORS.red} />}
              <div className="flex-1">
                <div className="font-medium" style={{ color: COLORS.ink }}>
                  {r.source} — {r.ok ? `OK (${r.latencyMs}ms${r.cached ? ", cached" : ", fresh"})` : `failed (${r.status ?? "no response"})`}
                </div>
                {!r.ok && (
                  <div className="text-xs mt-0.5" style={{ color: COLORS.sub }}>
                    {r.cause ? <span className="font-mono">[{r.cause}]</span> : null} {r.message}
                    {r.url && <div className="truncate">URL: {r.url}</div>}
                    {r.body && <div className="truncate">Body: {r.body}</div>}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
