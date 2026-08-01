import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  TrendingUp, TrendingDown, Minus, RefreshCw, Plus, Trash2, ChevronDown,
  Circle, Pencil, X, Check, AlertCircle, AlertTriangle, HelpCircle, Eye
} from "lucide-react";
import { LineChart, Line, ResponsiveContainer } from "recharts";
import DiagnosticsPanel from "./DiagnosticsPanel";
import CollapsibleSection from "./CollapsibleSection";
import { StatusPill, MomentumBadge } from "./MetricBadges";
import { useStoredJSON } from "../lib/useStoredJSON";
import { PROTOCOLS, CATEGORIES, CATEGORY_LABELS } from "../lib/registry/protocols";
import { getMetric, criticalMetricsForCategory } from "../lib/registry/metrics";
import { TRACKED_PERP_DEX_IDS } from "../lib/providers/perpDex";
import { classifyMomentum } from "../lib/momentum";
import { computeMetricStatus, METRIC_STATUS } from "../lib/metricStatus";

const TRACKED_LENDING_IDS = ["aave", "morpho", "compound"];

/* =========================================================================
   THESIS STRENGTH CHECKLISTS — the interpretation layer that drives the
   score. Perpetual DEX uses the exact weights specified for this template.
   Lending / L1-L2 remain the Prompt-1 placeholders (unbuilt templates).
   ========================================================================= */
const TYPE_CHECKLISTS = {
  [CATEGORIES.PERP_DEX]: [
    { id: "volumeTrend",             label: "Trading volume trending up",                          weight: 0.20 },
    { id: "shareOfTrackedVolume",    label: "Share of tracked perpetual-DEX volume increasing",    weight: 0.20 },
    { id: "feesRevenueTrend",        label: "Fees and revenue trending up",                        weight: 0.20 },
    { id: "openInterestTrend",       label: "Open interest trending up",                           weight: 0.10 },
    { id: "activeTraderTrend",       label: "Active traders trending up",                          weight: 0.10 },
    { id: "liquidityTvlHealth",      label: "Liquidity / TVL healthy",                             weight: 0.05 },
    { id: "tokenholderValueAccrual", label: "Revenue accrues to tokenholders",                     weight: 0.05 },
    { id: "valuationAttractive",     label: "Valuation attractive (Mcap/TVL reasonable)",          weight: 0.05 },
    { id: "riskOk",                  label: "No unresolved red risk flags",                        weight: 0.05 },
  ],
  [CATEGORIES.LENDING]: [
    { id: "suppliedAssetsTrend",       label: "Supplied assets trending up",                 weight: 0.15 },
    { id: "borrowsTrend",              label: "Outstanding borrows trending up",             weight: 0.15 },
    { id: "utilizationHealthy",        label: "Utilization healthy (not collapsing/spiking)",weight: 0.15 },
    { id: "feesRevenueTrend",          label: "Fees and revenue trending up",                weight: 0.15 },
    { id: "activeUsersTrend",          label: "Active suppliers and borrowers trending up",  weight: 0.10 },
    { id: "netFlowsPositive",          label: "Net flows positive",                          weight: 0.10 },
    { id: "badDebtLow",                label: "Bad debt and liquidations under control",     weight: 0.10 },
    { id: "lendingMarketShareUp",      label: "Share of tracked lending market increasing",  weight: 0.05 },
    { id: "lendingTokenholderAccrual", label: "Revenue accrues to tokenholders",             weight: 0.03 },
    { id: "valuationAttractive",       label: "Valuation attractive (revenue-based, not TVL alone)", weight: 0.02 },
  ],
  [CATEGORIES.L1_L2]: [
    { id: "transactionsGrowing", label: "Transactions growing",        weight: 0.30 },
    { id: "developerActivityUp", label: "Developer activity up",        weight: 0.20 },
    { id: "stablecoinInflowsUp", label: "Stablecoin inflows positive",  weight: 0.20 },
    { id: "tvlGrowing",          label: "TVL growing",                  weight: 0.20 },
    { id: "valuationAttractive", label: "Valuation attractive",         weight: 0.10 },
  ],
};

/* Risk Monitor categories — perpetual DEX gets its own specified list.
   Everything defaults to Not Assessed; nothing is ever presumed Healthy. */
const RISK_CATEGORIES_BY_TYPE = {
  [CATEGORIES.PERP_DEX]: [
    { id: "smartContract", label: "Smart-contract security" },
    { id: "oracle", label: "Oracle risk" },
    { id: "liquidity", label: "Liquidity risk" },
    { id: "liquidationSystem", label: "Liquidation-system risk" },
    { id: "governance", label: "Governance risk" },
    { id: "tokenInflation", label: "Token inflation" },
    { id: "treasury", label: "Treasury health" },
    { id: "regulatory", label: "Regulatory risk" },
    { id: "competitivePressure", label: "Competitive pressure" },
  ],
  [CATEGORIES.LENDING]: [
    { id: "smartContract", label: "Smart-contract risk" },
    { id: "oracle", label: "Oracle risk" },
    { id: "collateral", label: "Collateral risk" },
    { id: "liquidation", label: "Liquidation risk" },
    { id: "badDebt", label: "Bad-debt risk" },
    { id: "stablecoin", label: "Stablecoin risk" },
    { id: "liquidity", label: "Liquidity risk" },
    { id: "governance", label: "Governance risk" },
    { id: "chainConcentration", label: "Chain concentration" },
    { id: "regulatory", label: "Regulatory risk" },
  ],
};
const DEFAULT_RISK_CATEGORIES = [
  { id: "security", label: "Security" }, { id: "governance", label: "Governance" },
  { id: "liquidity", label: "Liquidity" }, { id: "competition", label: "Competition" },
  { id: "inflation", label: "Token Inflation" }, { id: "treasury", label: "Treasury" },
  { id: "devActivity", label: "Developer Activity" },
];
const RISK_CYCLE = ["unassessed", "green", "yellow", "red"];

const COLORS = {
  ink: "#12161C", sub: "#6B7280", line: "#E6E8EB", panel: "#FAFAFA",
  green: "#137A4A", greenBg: "#E9F6EF",
  amber: "#9A6700", amberBg: "#FFF6DF",
  red: "#B3261E", redBg: "#FCEAE9",
  navy: "#12305C", navyBg: "#EEF2F8",
  gray: "#F1F2F4",
};
const RISK_STYLE = {
  unassessed: { bg: COLORS.gray, fg: COLORS.sub, label: "Not assessed" },
  green: { bg: COLORS.greenBg, fg: COLORS.green, label: "Healthy" },
  yellow: { bg: COLORS.amberBg, fg: COLORS.amber, label: "Monitor" },
  red: { bg: COLORS.redBg, fg: COLORS.red, label: "Concern" },
};

const fmtUSD = (n, opts = {}) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (abs >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (abs >= 1e3) return "$" + (n / 1e3).toFixed(2) + "K";
  return "$" + n.toFixed(opts.small ? 4 : 2);
};
const fmtPct = (n) => (n === null || n === undefined || Number.isNaN(n)) ? "—" : (n > 0 ? "+" : "") + n.toFixed(1) + "%";
const pctColor = (n) => (n === null || n === undefined || Number.isNaN(n)) ? COLORS.sub : n > 0.5 ? COLORS.green : n < -0.5 ? COLORS.red : COLORS.sub;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const todayStr = () => new Date().toISOString().slice(0, 10);
const directionOf = (d) => (d === null || d === undefined) ? null : d > 1 ? true : d < -1 ? false : null;

/* =========================================================================
   DATA LAYER — CoinGecko + DeFiLlama TVL/fees/revenue via our /api/* proxy
   (unaffected by the 402 — that pipeline was always free and still is).
   ========================================================================= */
async function callApi(path, opts) {
  try {
    const res = await fetch(path, opts);
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.error || { message: `Request to ${path} failed (${res.status})`, status: res.status } };
    }
    return { ok: true, data: json.data, cached: !!json.cached };
  } catch (e) {
    return { ok: false, error: { message: `Network error calling ${path}: ${e.message}`, status: 0, cause: "network_or_cors" } };
  }
}
function seriesChange(series, daysAgo) {
  if (!series || series.length < 2) return null;
  const last = series[series.length - 1].v;
  const idx = Math.max(0, series.length - 1 - daysAgo);
  const past = series[idx].v;
  if (!past) return null;
  return ((last - past) / past) * 100;
}

function useProtocolData(protocol) {
  const [state, setState] = useState({ loading: true, updatedAt: null, cg: null, tvlSeries: null, feesSeries: null, revSeries: null, cached: {}, errors: {} });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [cgRes, tvlRes, feesRes, revRes] = await Promise.all([
      callApi(`/api/coingecko?id=${encodeURIComponent(protocol.coingeckoId)}`),
      callApi(`/api/llama-protocol?slug=${encodeURIComponent(protocol.defillamaProtocolSlug)}`),
      callApi(`/api/llama-fees?slug=${encodeURIComponent(protocol.defillamaFeesSlug)}&type=dailyFees`),
      callApi(`/api/llama-fees?slug=${encodeURIComponent(protocol.defillamaFeesSlug)}&type=dailyRevenue`),
    ]);
    setState({
      loading: false,
      updatedAt: new Date(),
      cg: cgRes.ok ? cgRes.data : null,
      tvlSeries: tvlRes.ok ? tvlRes.data : null,
      feesSeries: feesRes.ok ? feesRes.data : null,
      revSeries: revRes.ok ? revRes.data : null,
      cached: { coingecko: cgRes.cached, tvl: tvlRes.cached, fees: feesRes.cached, revenue: revRes.cached },
      errors: {
        coingecko: cgRes.ok ? null : cgRes.error,
        tvl: tvlRes.ok ? null : tvlRes.error,
        fees: feesRes.ok ? null : feesRes.error,
        revenue: revRes.ok ? null : revRes.error,
      },
    });
  }, [protocol]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

/** Fetches volume + OI for the 3 tracked perp-DEX protocols in parallel,
    via their own official APIs (see lib/providers/perpDex.js) — NOT via
    DeFiLlama's paid derivatives endpoint. Runs once, independent of which
    protocol is currently selected, so the comparison table and the
    selected protocol's own numbers come from one consistent fetch using
    the same fields and the same point in time for every protocol. */
function useTrackedPerpDexVolumes() {
  const [results, setResults] = useState({});
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    const entries = await Promise.all(
      TRACKED_PERP_DEX_IDS.map(async (id) => {
        const r = await callApi(`/api/perpdex-volume-oi?protocolId=${id}`);
        return [id, r];
      })
    );
    setResults(Object.fromEntries(entries));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { results, loading, reload: load };
}

/** Fetches supplied/borrowed data for the 3 tracked lending protocols in
    parallel via DeFiLlama, independent of which protocol is selected —
    same pattern as useTrackedPerpDexVolumes, for the same reason: a
    consistent, same-point-in-time comparison set and share denominator. */
function useTrackedLendingData() {
  const [results, setResults] = useState({});
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    const entries = await Promise.all(
      TRACKED_LENDING_IDS.map(async (id) => {
        const protocolMeta = PROTOCOLS.find((p) => p.id === id);
        const r = await callApi(`/api/lending-metrics?slug=${protocolMeta.defillamaProtocolSlug}`);
        return [id, r];
      })
    );
    setResults(Object.fromEntries(entries));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { results, loading, reload: load };
}

/** Attempts a Dune-sourced active-trader count for one period (daily/7d/30d).
    Returns { value, ok, notConfigured } — never fabricates a number when
    no query ID is set for this protocol, per lib/providers/dune.js. */
function useDuneMetric(protocolId, metric) {
  const [state, setState] = useState({ value: null, ok: false, notConfigured: true, loading: true });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await callApi(`/api/dune-traders?protocolId=${protocolId}&metric=${metric}`);
      if (cancelled) return;
      if (r.ok) setState({ value: r.data.value, ok: true, notConfigured: false, loading: false });
      else setState({ value: null, ok: false, notConfigured: r.error?.cause === "not_configured", loading: false, error: r.error });
    })();
    return () => { cancelled = true; };
  }, [protocolId, metric]);
  return state;
}

/** Client-side + (when configured) server-side daily snapshot history. The
    official APIs only return a current snapshot, not a time series — this
    builds a real 7D/30D trend over time from repeated visits, and honestly
    reports "insufficient data" (via seriesChange returning null) until
    enough days accumulate, rather than fabricating a trend from one point.

    AUDIT FIX (item 8): history now also syncs through /api/history, which
    writes to Upstash Redis when UPSTASH_REDIS_REST_URL/TOKEN are configured
    server-side — so history survives a device change, not just a browser.
    When that isn't configured, /api/history responds { configured: false }
    and this hook silently keeps using localStorage only, exactly as before. */
function useDailySnapshotHistory(historyKey, currentValue, ok) {
  const [history, setHistory] = useStoredJSON(historyKey, []);
  const [serverSynced, setServerSynced] = useState(false);
  const fingerprint = ok ? `${currentValue}` : "none";

  // One-time merge: pull server history (if any) into local on first mount
  // for this key, preferring whichever history is longer (more days seen).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/history?key=${encodeURIComponent(historyKey)}`);
        const json = await res.json();
        if (cancelled) return;
        if (json.configured && Array.isArray(json.data) && json.data.length > history.length) {
          setHistory(json.data);
        }
      } catch (e) { /* server history unavailable — local-only is fine */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyKey]);

  useEffect(() => {
    if (!ok || currentValue === null || currentValue === undefined) return;
    const today = todayStr();
    const last = history[history.length - 1];
    let next = history;
    if (last && last.date === today) {
      if (last.v !== currentValue) { next = [...history.slice(0, -1), { date: today, v: currentValue }]; setHistory(next); }
    } else {
      next = [...history, { date: today, v: currentValue }].slice(-180);
      setHistory(next);
    }
    // Best-effort server write — failures here don't block local history.
    fetch(`/api/history?key=${encodeURIComponent(historyKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ entry: { date: today, v: currentValue } }),
    }).then((r) => r.json()).then((j) => setServerSynced(!!j.configured)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fingerprint]);

  return history;
}

/* =========================================================================
   SMALL PRIMITIVES
   ========================================================================= */
function TrendArrow({ value, size = 14 }) {
  if (value === null || value === undefined || Number.isNaN(value)) return <Minus size={size} color={COLORS.sub} />;
  if (value > 0.5) return <TrendingUp size={size} color={COLORS.green} />;
  if (value < -0.5) return <TrendingDown size={size} color={COLORS.red} />;
  return <Minus size={size} color={COLORS.sub} />;
}
function Sparkline({ data, positive }) {
  if (!data || data.length < 2) return <div className="h-9 flex items-center text-xs" style={{ color: COLORS.sub }}>no history</div>;
  const chartData = data.slice(-30).map((d, i) => ({ i, v: d.v }));
  return (
    <div className="h-9 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData}><Line type="monotone" dataKey="v" stroke={positive ? COLORS.green : COLORS.red} strokeWidth={1.5} dot={false} /></LineChart>
      </ResponsiveContainer>
    </div>
  );
}
function FactRow({ label, value, d }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span style={{ color: COLORS.sub }}>{label}</span>
      <div className="flex items-center gap-1.5 font-mono tabular-nums">
        <span style={{ color: COLORS.ink }}>{value}</span>
        {d !== undefined && <><TrendArrow value={d} size={12} /><span style={{ color: pctColor(d) }}>{fmtPct(d)}</span></>}
      </div>
    </div>
  );
}

/** One row of the Reconciliation table: shows the dashboard's own value,
    formula and timestamp next to a user-entered cross-check value pulled
    manually from the protocol's official site, with variance computed
    automatically. A free independent second live source for these numbers
    doesn't exist, so this is a fast manual verification tool rather than
    a fabricated "auto-verified" claim. */
function ReconciliationRow({ label, dashboardValue, source, formula, timestamp, checkUrl, manualValue, onManualChange }) {
  const manualNum = manualValue === "" ? null : Number(manualValue);
  const variance = (dashboardValue !== null && dashboardValue !== undefined && manualNum !== null && manualNum !== 0)
    ? ((dashboardValue - manualNum) / manualNum) * 100 : null;
  return (
    <div className="py-3 border-b last:border-0" style={{ borderColor: COLORS.line }}>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="text-sm font-medium" style={{ color: COLORS.ink }}>{label}</span>
        {checkUrl && <a href={checkUrl} target="_blank" rel="noreferrer" className="text-xs underline" style={{ color: COLORS.navy }}>Check official source ↗</a>}
      </div>
      <div className="grid gap-3 mt-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
        <div><div className="text-[11px] uppercase" style={{ color: COLORS.sub }}>Dashboard value</div><div className="font-mono text-sm">{dashboardValue !== null && dashboardValue !== undefined ? fmtUSD(dashboardValue) : "—"}</div></div>
        <div>
          <div className="text-[11px] uppercase" style={{ color: COLORS.sub }}>Your cross-check value</div>
          <input value={manualValue} onChange={(e) => onManualChange(e.target.value)} placeholder="paste from official source" className="border rounded px-2 py-1 text-sm font-mono w-full" style={{ borderColor: COLORS.line }} />
        </div>
        <div><div className="text-[11px] uppercase" style={{ color: COLORS.sub }}>Variance</div><div className="font-mono text-sm" style={{ color: variance === null ? COLORS.sub : Math.abs(variance) < 5 ? COLORS.green : Math.abs(variance) < 15 ? COLORS.amber : COLORS.red }}>{variance !== null ? fmtPct(variance) : "—"}</div></div>
        <div><div className="text-[11px] uppercase" style={{ color: COLORS.sub }}>As of</div><div className="text-xs" style={{ color: COLORS.sub }}>{timestamp ? timestamp.toLocaleString() : "—"}</div></div>
      </div>
      <p className="text-[11px] mt-1" style={{ color: COLORS.sub }}>Source: {source || "—"} · Formula: {formula || "—"}</p>
    </div>
  );
}

/* =========================================================================
   METRIC CARD
   ========================================================================= */
function MetricCard({ metricId, info, editableValue, onEditValue, valueOverride }) {
  const def = getMetric(metricId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(editableValue ?? "");
  const isNA = info.status === METRIC_STATUS.NOT_APPLICABLE;

  return (
    <div className="bg-white border rounded-lg p-4 flex flex-col gap-2" style={{ borderColor: COLORS.line, opacity: isNA ? 0.55 : 1 }}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide" style={{ color: COLORS.sub }} title={def?.definition}>{def?.displayName || metricId}</span>
        <StatusPill status={info.status} />
      </div>

      {isNA ? (
        <p className="text-sm" style={{ color: COLORS.sub }}>Not applicable to this protocol category.</p>
      ) : editableValue !== undefined && editing ? (
        <div className="flex items-center gap-1.5">
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)}
            className="w-full text-lg font-mono border rounded px-1.5 py-0.5" style={{ borderColor: COLORS.line }} placeholder="value" />
          <button onClick={() => { onEditValue(draft); setEditing(false); }} className="p-1 rounded hover:bg-gray-100"><Check size={16} color={COLORS.green} /></button>
          <button onClick={() => setEditing(false)} className="p-1 rounded hover:bg-gray-100"><X size={16} color={COLORS.sub} /></button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <span className="text-xl font-mono tabular-nums" style={{ color: COLORS.ink }}>
              {valueOverride !== undefined ? valueOverride : info.value === null || info.value === undefined ? "—" : def?.unit === "%" ? info.value.toFixed(1) + "%" : def?.unit === "count" ? Number(info.value).toLocaleString() : fmtUSD(info.value)}
            </span>
            {editableValue !== undefined && <button onClick={() => setEditing(true)} className="p-0.5 rounded hover:bg-gray-100"><Pencil size={13} color={COLORS.sub} /></button>}
          </div>
          {(info.d7 !== undefined || info.d30 !== undefined) && (
            <div className="flex items-center gap-3 text-sm font-mono tabular-nums flex-wrap">
              <div className="flex items-center gap-1"><TrendArrow value={info.d7} size={13} /><span style={{ color: pctColor(info.d7) }}>{fmtPct(info.d7)}</span><span className="text-[10px]" style={{ color: COLORS.sub }}>7D</span></div>
              <div className="flex items-center gap-1"><TrendArrow value={info.d30} size={13} /><span style={{ color: pctColor(info.d30) }}>{fmtPct(info.d30)}</span><span className="text-[10px]" style={{ color: COLORS.sub }}>30D</span></div>
              {info.d90 !== undefined && <div className="flex items-center gap-1"><TrendArrow value={info.d90} size={13} /><span style={{ color: pctColor(info.d90) }}>{fmtPct(info.d90)}</span><span className="text-[10px]" style={{ color: COLORS.sub }}>90D</span></div>}
            </div>
          )}
          {info.momentum && <MomentumBadge momentum={info.momentum} />}
          {info.series && <Sparkline data={info.series} positive={(info.d7 ?? 0) >= 0} />}
          {info.unavailableReason && (info.value === null || info.value === undefined) && (
            <p className="text-[11px]" style={{ color: COLORS.amber }}>Auto-fetch failed to parse a value — enter manually below. Diagnostic: {info.unavailableReason}</p>
          )}
          <p className="text-[11px]" style={{ color: COLORS.sub }}>
            {info.source || "—"} · updated {info.lastUpdate ? info.lastUpdate.toLocaleTimeString() : "—"}
          </p>
        </>
      )}
    </div>
  );
}

/* =========================================================================
   TRACKED PERP-DEX COMPARISON — replaces the old "Top 5" ranking table,
   which depended on DeFiLlama's paid derivatives endpoint. This is honest
   about being a smaller, explicitly-named tracked set, not the full
   category (per the market-share labeling requirement).
   ========================================================================= */
function TrackedComparison({ tracked, loading, reload, protocolId }) {
  const rows = TRACKED_PERP_DEX_IDS.map((id) => {
    const r = tracked.results[id];
    const protocolMeta = PROTOCOLS.find((p) => p.id === id);
    const httpOk = !!r?.ok;
    const volumeValid = httpOk && r.data.volume24h !== null && r.data.volume24h !== undefined;
    const oiValid = httpOk && r.data.openInterestUsd !== null && r.data.openInterestUsd !== undefined;
    return {
      id, name: protocolMeta?.name || id, httpOk, volumeValid, oiValid,
      data: httpOk ? r.data : null,
      error: !httpOk ? r?.error : null,
      excludeReason: !httpOk ? (r?.error?.message || "fetch failed") : !volumeValid ? r.data.volumeUnavailableReason : null,
    };
  });
  const included = rows.filter((r) => r.volumeValid);
  const excluded = rows.filter((r) => !r.volumeValid);
  const total = included.reduce((s, r) => s + r.data.volume24h, 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: COLORS.sub }}>
          Tracked set: {rows.map((r) => r.name).join(", ")} — NOT the full perpetual-DEX category (that requires DeFiLlama's paid derivatives API). Same field (24h official-API volume) and same point in time for every protocol shown.
          {" "}Share denominator uses only protocols with a valid volume reading: {included.length ? included.map((r) => r.name).join(", ") : "none currently"} (Σ = {fmtUSD(total)}).
        </p>
        <button onClick={reload} className="p-1.5 rounded hover:bg-gray-100 flex-shrink-0"><RefreshCw size={14} color={COLORS.sub} className={loading ? "animate-spin" : ""} /></button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left border-b" style={{ borderColor: COLORS.line }}>
            {["Protocol", "24h Volume", "Share of tracked", "Open Interest", "Status"].map((h) => (
              <th key={h} className="py-2 font-medium text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0" style={{ borderColor: COLORS.line, background: r.id === protocolId ? COLORS.navyBg : "transparent" }}>
                <td className="py-2.5 font-medium">{r.name}{r.id === protocolId ? " (you)" : ""}</td>
                <td className="py-2.5 font-mono tabular-nums">{r.volumeValid ? fmtUSD(r.data.volume24h) : "excluded"}</td>
                <td className="py-2.5 font-mono tabular-nums">{r.volumeValid && total > 0 ? ((r.data.volume24h / total) * 100).toFixed(1) + "%" : "—"}</td>
                <td className="py-2.5 font-mono tabular-nums">{r.oiValid ? fmtUSD(r.data.openInterestUsd) : "—"}</td>
                <td className="py-2.5">
                  {r.volumeValid ? <StatusPill status="Live" /> : <span className="text-xs" style={{ color: COLORS.red }}>{r.error ? `[${r.error.cause}] ${r.error.message}` : `Excluded: ${r.excludeReason}`}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {excluded.length > 0 && (
        <p className="text-xs mt-2" style={{ color: COLORS.amber }}>
          {excluded.length} of {rows.length} protocols excluded from the share calculation this refresh — see reasons above. Excluding, not zeroing, keeps the remaining protocols' shares accurate.
        </p>
      )}
    </div>
  );
}

/* =========================================================================
   RISK MONITOR
   ========================================================================= */
function RiskMonitor({ protocolId, categories, onChange }) {
  const [risks, setRisks] = useStoredJSON(`dashboard:risk:${protocolId}`, Object.fromEntries(categories.map((c) => [c.id, "unassessed"])));
  useEffect(() => { onChange && onChange(risks); }, [risks]); // eslint-disable-line
  const cycle = (id) => { const cur = risks[id] || "unassessed"; setRisks({ ...risks, [id]: RISK_CYCLE[(RISK_CYCLE.indexOf(cur) + 1) % RISK_CYCLE.length] }); };
  return (
    <div>
      <p className="text-xs mb-3" style={{ color: COLORS.sub }}>Tap a tile to cycle: Not assessed → Healthy → Monitor → Concern. Nothing defaults to Healthy.</p>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        {categories.map((c) => {
          const status = risks[c.id] || "unassessed"; const s = RISK_STYLE[status];
          return (
            <button key={c.id} onClick={() => cycle(c.id)} className="flex flex-col items-start gap-1.5 rounded-md px-3 py-2.5 text-left transition-colors" style={{ background: s.bg }}>
              <span className="text-xs font-medium" style={{ color: COLORS.ink }}>{c.label}</span>
              <span className="flex items-center gap-1.5 text-xs font-medium" style={{ color: s.fg }}><Circle size={8} fill={s.fg} stroke="none" />{s.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* =========================================================================
   WATCH LIST
   ========================================================================= */
function WatchList({ protocolId }) {
  const [items, setItems] = useStoredJSON(`dashboard:watchlist:${protocolId}`, []);
  const [draft, setDraft] = useState({ text: "", date: "" });
  const add = () => { if (!draft.text) return; setItems([{ ...draft, id: Date.now(), done: false }, ...items]); setDraft({ text: "", date: "" }); };
  const toggle = (id) => setItems(items.map((i) => i.id === id ? { ...i, done: !i.done } : i));
  const remove = (id) => setItems(items.filter((i) => i.id !== id));
  return (
    <div>
      <p className="text-xs mb-3" style={{ color: COLORS.sub }}>Upcoming events that could materially change the thesis — product launches, governance votes, unlocks, reports.</p>
      <div className="flex gap-2 mb-3">
        <input placeholder="e.g. Token unlock" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} className="flex-1 border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }} />
        <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }} />
        <button onClick={add} className="text-xs font-medium px-3 py-1.5 rounded-md" style={{ background: COLORS.navy, color: "white" }}>Add</button>
      </div>
      {items.length === 0 ? <p className="text-sm py-2" style={{ color: COLORS.sub }}>Nothing on the watch list yet.</p> : (
        <div className="flex flex-col divide-y" style={{ borderColor: COLORS.line }}>
          {items.map((i) => (
            <div key={i.id} className="flex items-center justify-between py-2">
              <button onClick={() => toggle(i.id)} className="flex items-center gap-2 text-sm text-left" style={{ color: i.done ? COLORS.sub : COLORS.ink, textDecoration: i.done ? "line-through" : "none" }}>
                <Check size={14} color={i.done ? COLORS.green : COLORS.line} /> {i.text} {i.date && <span className="text-xs" style={{ color: COLORS.sub }}>· {i.date}</span>}
              </button>
              <button onClick={() => remove(i.id)} className="p-1 rounded hover:bg-gray-100"><Trash2 size={13} color={COLORS.sub} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   THESIS CHANGE LOG
   ========================================================================= */
function ThesisLog({ entries, setEntries, suggestion }) {
  const [draft, setDraft] = useState({ improved: "", worsened: "", decision: "Hold", notes: "" });
  const [adding, setAdding] = useState(false);
  const lastEntry = entries[0];
  const addEntry = () => {
    if (!draft.improved && !draft.worsened && !draft.notes) return;
    setEntries([{ ...draft, date: todayStr(), id: Date.now() }, ...entries]);
    setDraft({ improved: "", worsened: "", decision: "Hold", notes: "" });
    setAdding(false);
  };
  const removeEntry = (id) => setEntries(entries.filter((e) => e.id !== id));
  const applySuggestion = () => setDraft({ ...draft, improved: suggestion.improved || draft.improved, worsened: suggestion.worsened || draft.worsened });

  return (
    <div>
      {lastEntry && (
        <div className="rounded-md px-3 py-2.5 text-sm mb-3" style={{ background: COLORS.navyBg, color: COLORS.navy }}>
          <span className="font-semibold">Last update ({lastEntry.date}):</span> {lastEntry.notes || [lastEntry.improved, lastEntry.worsened].filter(Boolean).join(" · ") || `Decision: ${lastEntry.decision}`}
        </div>
      )}
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs" style={{ color: COLORS.sub }}>{entries.length} entr{entries.length === 1 ? "y" : "ies"}</span>
        {!adding && <button onClick={() => setAdding(true)} className="flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-md" style={{ background: COLORS.navy, color: "white" }}><Plus size={13} /> New entry</button>}
      </div>
      {adding && (
        <div className="border rounded-md p-3 mb-4 flex flex-col gap-2" style={{ borderColor: COLORS.line, background: COLORS.panel }}>
          {(suggestion.improved || suggestion.worsened) && (
            <button onClick={applySuggestion} className="flex items-center gap-1.5 text-xs font-medium self-start px-2.5 py-1.5 rounded-md border" style={{ borderColor: COLORS.navy, color: COLORS.navy, background: "white" }}>Fill from today's data</button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="What improved" value={draft.improved} onChange={(e) => setDraft({ ...draft, improved: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }} />
            <input placeholder="What worsened" value={draft.worsened} onChange={(e) => setDraft({ ...draft, worsened: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }} />
          </div>
          <div className="flex gap-2 items-center">
            <select value={draft.decision} onChange={(e) => setDraft({ ...draft, decision: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }}>{["Add", "Hold", "Trim", "Exit"].map((d) => <option key={d}>{d}</option>)}</select>
            <input placeholder="Notes — why did your view change?" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className="flex-1 border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }} />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setAdding(false)} className="text-xs px-2.5 py-1 rounded" style={{ color: COLORS.sub }}>Cancel</button>
            <button onClick={addEntry} className="text-xs px-2.5 py-1 rounded font-medium" style={{ background: COLORS.navy, color: "white" }}>Save entry</button>
          </div>
        </div>
      )}
      {entries.length === 0 ? <p className="text-sm py-4 text-center" style={{ color: COLORS.sub }}>No entries yet. Log a note whenever your view on this protocol shifts.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b" style={{ borderColor: COLORS.line }}>{["Date", "Improved", "Worsened", "Decision", "Notes", ""].map((h) => <th key={h} className="py-2 font-medium text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>{h}</th>)}</tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b last:border-0 align-top" style={{ borderColor: COLORS.line }}>
                  <td className="py-2.5 font-mono whitespace-nowrap" style={{ color: COLORS.sub }}>{e.date}</td>
                  <td className="py-2.5">{e.improved || "—"}</td>
                  <td className="py-2.5">{e.worsened || "—"}</td>
                  <td className="py-2.5 font-medium">{e.decision}</td>
                  <td className="py-2.5" style={{ color: COLORS.sub }}>{e.notes || "—"}</td>
                  <td className="py-2.5"><button onClick={() => removeEntry(e.id)} className="p-1 rounded hover:bg-gray-100"><Trash2 size={13} color={COLORS.sub} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   MAIN DASHBOARD
   ========================================================================= */
export default function CryptoProtocolDashboard() {
  const [protocolId, setProtocolId] = useStoredJSON("dashboard:protocol", "gmx");
  const protocol = PROTOCOLS.find((p) => p.id === protocolId) || PROTOCOLS[0];
  const checklistDefs = TYPE_CHECKLISTS[protocol.category] || TYPE_CHECKLISTS[CATEGORIES.PERP_DEX];
  const riskCategories = RISK_CATEGORIES_BY_TYPE[protocol.category] || DEFAULT_RISK_CATEGORIES;
  const isPerpDex = protocol.category === CATEGORIES.PERP_DEX;
  const isTracked = TRACKED_PERP_DEX_IDS.includes(protocol.id);
  const isLending = protocol.category === CATEGORIES.LENDING;
  const isLendingTracked = TRACKED_LENDING_IDS.includes(protocol.id);

  const data = useProtocolData(protocol);
  const tracked = useTrackedPerpDexVolumes();
  const lendingTracked = useTrackedLendingData();

  const [risksState, setRisksState] = useState(null);
  const [dailyTraders, setDailyTraders] = useStoredJSON(`dashboard:manual:dailyTraders:${protocol.id}`, { value: null });
  const [traders7d, setTraders7d] = useStoredJSON(`dashboard:manual:traders7d:${protocol.id}`, { value: null });
  const [traders30d, setTraders30d] = useStoredJSON(`dashboard:manual:traders30d:${protocol.id}`, { value: null });
  const duneDailyTraders = useDuneMetric(protocol.id, "daily");
  const duneTraders7d = useDuneMetric(protocol.id, "7d");
  const duneTraders30d = useDuneMetric(protocol.id, "30d");
  const [activeTraderTrendManual, setActiveTraderTrendManual] = useStoredJSON(`dashboard:manual:traderTrend:${protocol.id}`, "Unknown");
  const [tokenholderAccrual, setTokenholderAccrual] = useStoredJSON(`dashboard:manual:tokenholderAccrual:${protocol.id}`, { level: "Unknown", note: "" });
  const [liquidityConcentration, setLiquidityConcentration] = useStoredJSON(`dashboard:manual:liquidityConcentration:${protocol.id}`, { value: null });
  const [reconciliation, setReconciliation] = useStoredJSON(`dashboard:reconciliation:${protocol.id}`, { volume: "", oi: "" });
  const [manualVolumeOI, setManualVolumeOI] = useStoredJSON(`dashboard:manual:volumeOI:${protocol.id}`, { volume: "", oi: "" });

  // Lending-specific manual state
  const [suppliers7d, setSuppliers7d] = useStoredJSON(`dashboard:manual:suppliers7d:${protocol.id}`, { value: null });
  const [suppliers30d, setSuppliers30d] = useStoredJSON(`dashboard:manual:suppliers30d:${protocol.id}`, { value: null });
  const [borrowers7d, setBorrowers7d] = useStoredJSON(`dashboard:manual:borrowers7d:${protocol.id}`, { value: null });
  const [borrowers30d, setBorrowers30d] = useStoredJSON(`dashboard:manual:borrowers30d:${protocol.id}`, { value: null });
  const [activeUsersTrendManual, setActiveUsersTrendManual] = useStoredJSON(`dashboard:manual:activeUsersTrend:${protocol.id}`, "Unknown");
  const [liquidations, setLiquidations] = useStoredJSON(`dashboard:manual:liquidations:${protocol.id}`, { value: null });
  const [badDebt, setBadDebt] = useStoredJSON(`dashboard:manual:badDebt:${protocol.id}`, { value: null }); // NEVER default to 0 — absence must read as unknown, not "no bad debt"
  const [manualSupplyBorrow, setManualSupplyBorrow] = useStoredJSON(`dashboard:manual:supplyBorrow:${protocol.id}`, { supplied: "", borrowed: "" });
  const [collateralConcentration, setCollateralConcentration] = useStoredJSON(`dashboard:manual:collateralConcentration:${protocol.id}`, { value: null });
  const [stablecoinExposure, setStablecoinExposure] = useStoredJSON(`dashboard:manual:stablecoinExposure:${protocol.id}`, { value: null });
  const [lendingTokenholderAccrual, setLendingTokenholderAccrual] = useStoredJSON(`dashboard:manual:lendingTokenholderAccrual:${protocol.id}`, { level: "Unknown", note: "" });
  const [lendingReconciliation, setLendingReconciliation] = useStoredJSON(`dashboard:lendingReconciliation:${protocol.id}`, { supplied: "", borrowed: "" });

  const [recOverride, setRecOverride] = useStoredJSON(`dashboard:rec:${protocol.id}`, null);
  const [forceShowRec, setForceShowRec] = useStoredJSON(`dashboard:forceRec:${protocol.id}`, false);
  const [investmentConviction, setInvestmentConviction] = useStoredJSON(`dashboard:conviction:${protocol.id}`, "Not set");
  const [checklistOverride, setChecklistOverride] = useStoredJSON(`dashboard:checklist:${protocol.id}`, {});
  const [allocation, setAllocation] = useStoredJSON(`dashboard:allocation:${protocol.id}`, { current: "", holdings: "" });
  const [scoreHistory, setScoreHistory] = useStoredJSON(`dashboard:scoreHistory:${protocol.id}`, []);
  const [logEntries, setLogEntries] = useStoredJSON(`dashboard:log:${protocol.id}`, []);
  const [protoMenuOpen, setProtoMenuOpen] = useState(false);

  const cg = data.cg;
  const price = cg?.price ?? null;
  const mcap = cg?.marketCap ?? null;
  const fdv = cg?.fdv ?? null;

  const tvl = data.tvlSeries ? data.tvlSeries[data.tvlSeries.length - 1]?.v : null;
  const tvl7d = seriesChange(data.tvlSeries, 7);
  const tvl30d = seriesChange(data.tvlSeries, 30);
  const tvl90d = seriesChange(data.tvlSeries, 90);

  const fees = data.feesSeries ? data.feesSeries[data.feesSeries.length - 1]?.v : null;
  const fees7d = seriesChange(data.feesSeries, 7);
  const fees30d = seriesChange(data.feesSeries, 30);
  const fees90d = seriesChange(data.feesSeries, 90);

  const rev = data.revSeries ? data.revSeries[data.revSeries.length - 1]?.v : null;
  const rev7d = seriesChange(data.revSeries, 7);
  const rev30d = seriesChange(data.revSeries, 30);
  const rev90d = seriesChange(data.revSeries, 90);

  /* ---------------- VOLUME / OI / SHARE — official APIs, not the 402'd DeFiLlama endpoint ---------------- */
  // AUDIT FIX: volume and OI availability are now checked INDEPENDENTLY.
  // The provider can succeed at the HTTP level (ok: true) while volume is
  // still genuinely unavailable (data.volume24h === null) — e.g. GMX's OI
  // comes from its official infra API while volume comes from a separate
  // feed that can fail on its own. Treating "ok" alone as "volume is good"
  // was exactly how a parsing failure became a displayed $0.
  const myTrackedEntry = tracked.results[protocol.id];
  const manualVol = manualVolumeOI.volume === "" ? null : Number(manualVolumeOI.volume);
  const manualOi = manualVolumeOI.oi === "" ? null : Number(manualVolumeOI.oi);
  const myVolumeOk = isTracked && !!myTrackedEntry?.ok && myTrackedEntry.data.volume24h !== null && myTrackedEntry.data.volume24h !== undefined;
  const myOiOk = isTracked && !!myTrackedEntry?.ok && myTrackedEntry.data.openInterestUsd !== null && myTrackedEntry.data.openInterestUsd !== undefined;
  const volume24h = myVolumeOk ? myTrackedEntry.data.volume24h : manualVol;
  const openInterestNow = myOiOk ? myTrackedEntry.data.openInterestUsd : manualOi;
  const volumeSource = myVolumeOk ? myTrackedEntry.data.source : (manualVol !== null ? "Manual entry" : null);
  const volumeUnavailableReason = isTracked && myTrackedEntry?.ok && !myVolumeOk ? myTrackedEntry.data.volumeUnavailableReason : null;

  // Share of tracked volume: only protocols with a genuinely valid (non-null)
  // volume figure count in the denominator. A protocol that "succeeded" at
  // the HTTP level but returned no parseable volume is excluded and named,
  // not silently treated as $0 (which would corrupt everyone else's share).
  const trackedOkEntries = TRACKED_PERP_DEX_IDS
    .map((id) => [id, tracked.results[id]])
    .filter(([, r]) => r?.ok && r.data.volume24h !== null && r.data.volume24h !== undefined);
  const trackedExcluded = TRACKED_PERP_DEX_IDS
    .map((id) => [id, tracked.results[id]])
    .filter(([, r]) => !r?.ok || r.data.volume24h === null || r.data.volume24h === undefined)
    .map(([id, r]) => ({ id, name: PROTOCOLS.find((p) => p.id === id)?.name || id, reason: !r?.ok ? (r?.error?.message || "fetch failed") : (r.data.volumeUnavailableReason || "volume unavailable") }));
  const trackedTotal = trackedOkEntries.reduce((s, [, r]) => s + (r.data.volume24h || 0), 0);
  const shareOfTracked = (myVolumeOk && trackedOkEntries.length >= 2 && trackedTotal > 0)
    ? (volume24h / trackedTotal) * 100 : null;
  const trackedNames = trackedOkEntries.map(([id]) => PROTOCOLS.find((p) => p.id === id)?.name || id);

  const volumeHistory = useDailySnapshotHistory(`dashboard:volumeHistory:${protocol.id}`, volume24h, myVolumeOk || manualVol !== null);
  const oiHistory = useDailySnapshotHistory(`dashboard:oiHistory:${protocol.id}`, openInterestNow, myOiOk || manualOi !== null);
  const shareHistory = useDailySnapshotHistory(`dashboard:shareHistory:${protocol.id}`, shareOfTracked, shareOfTracked !== null);

  const vol7dChange = seriesChange(volumeHistory, 7);
  const vol30dChange = seriesChange(volumeHistory, 30);
  const oi7dChange = seriesChange(oiHistory, 7);
  const oi30dChange = seriesChange(oiHistory, 30);
  const share7dChange = seriesChange(shareHistory, 7);

  // Read (not write) the other two tracked protocols' histories, purely to
  // compare growth rates for the "competitor growing faster" warning. Stays
  // empty/honest until those protocols have been visited enough to build a
  // history of their own.
  const otherTrackedIds = TRACKED_PERP_DEX_IDS.filter((id) => id !== protocol.id).slice(0, 2);
  const [competitorHistoryA] = useStoredJSON(`dashboard:volumeHistory:${otherTrackedIds[0] || "none"}`, []);
  const [competitorHistoryB] = useStoredJSON(`dashboard:volumeHistory:${otherTrackedIds[1] || "none"}`, []);
  const competitorGrowth = [
    { id: otherTrackedIds[0], name: PROTOCOLS.find((p) => p.id === otherTrackedIds[0])?.name, d7: seriesChange(competitorHistoryA, 7) },
    { id: otherTrackedIds[1], name: PROTOCOLS.find((p) => p.id === otherTrackedIds[1])?.name, d7: seriesChange(competitorHistoryB, 7) },
  ].filter((c) => c.d7 !== null);

  const mcapToTvl = mcap && tvl ? mcap / tvl : null;
  const fdvToTvl = fdv && tvl ? fdv / tvl : null;
  const mcapToRev = mcap && rev ? mcap / (rev * 365) : null;
  const fdvToRev = fdv && rev ? fdv / (rev * 365) : null;
  const volumeToTvl = volume24h && tvl ? volume24h / tvl : null;
  const revenueToFeesConversion = rev !== null && fees ? (rev / fees) * 100 : null;

  /* ---------------- LENDING TEMPLATE DATA ---------------- */
  const myLendingEntry = lendingTracked.results[protocol.id];
  const lendingFetchOk = isLendingTracked && !!myLendingEntry?.ok;
  const manualSupplied = manualSupplyBorrow.supplied === "" ? null : Number(manualSupplyBorrow.supplied);
  const manualBorrowed = manualSupplyBorrow.borrowed === "" ? null : Number(manualSupplyBorrow.borrowed);

  // DeFiLlama's TVL for lending nets out borrowed-and-relent assets — it is
  // NOT the same thing as gross Total Supplied. Kept as two distinct values
  // rather than one being silently substituted for the other.
  const lendingTvlNow = lendingFetchOk ? myLendingEntry.data.tvlNow : null;
  const totalSuppliedOk = lendingFetchOk && myLendingEntry.data.totalSupplied !== null;
  const totalSupplied = totalSuppliedOk ? myLendingEntry.data.totalSupplied : manualSupplied;
  const outstandingBorrowsOk = lendingFetchOk && myLendingEntry.data.borrowed !== null;
  const outstandingBorrows = outstandingBorrowsOk ? myLendingEntry.data.borrowed : manualBorrowed;
  const suppliedUnavailableReason = lendingFetchOk && !totalSuppliedOk ? myLendingEntry.data.totalSuppliedUnavailableReason : null;
  const utilizationRate = (totalSupplied && outstandingBorrows !== null) ? (outstandingBorrows / totalSupplied) * 100 : null;
  const chainConcentrationPct = lendingFetchOk ? myLendingEntry.data.chainConcentration : null;
  const chainConcentrationTop = lendingFetchOk ? myLendingEntry.data.topChain : null;

  const suppliedHistory = useDailySnapshotHistory(`dashboard:suppliedHistory:${protocol.id}`, totalSupplied, totalSuppliedOk || manualSupplied !== null);
  const borrowedHistory = useDailySnapshotHistory(`dashboard:borrowedHistory:${protocol.id}`, outstandingBorrows, outstandingBorrowsOk || manualBorrowed !== null);
  const utilizationHistory = useDailySnapshotHistory(`dashboard:utilizationHistory:${protocol.id}`, utilizationRate, utilizationRate !== null);

  const supplied7dChange = seriesChange(suppliedHistory, 7);
  const supplied30dChange = seriesChange(suppliedHistory, 30);
  const supplied90dChange = seriesChange(suppliedHistory, 90);
  const borrowed7dChange = seriesChange(borrowedHistory, 7);
  const borrowed30dChange = seriesChange(borrowedHistory, 30);
  const util7dChange = seriesChange(utilizationHistory, 7);
  const util30dChange = seriesChange(utilizationHistory, 30);
  // Net flows approximates deposits-minus-withdrawals as the $ change in
  // total supplied. This CANNOT fully separate token-price movement from
  // genuine net flows without unit-level (token quantity) data, which
  // isn't available from this source — disclosed honestly in the UI
  // rather than presented as a precise flow figure.
  const netFlows7d = (totalSupplied !== null && supplied7dChange !== null) ? totalSupplied * (supplied7dChange / 100) : null;

  const lendingTrackedOkEntries = TRACKED_LENDING_IDS
    .map((id) => [id, lendingTracked.results[id]])
    .filter(([, r]) => r?.ok && r.data.totalSupplied !== null && r.data.totalSupplied !== undefined);
  const lendingTrackedExcluded = TRACKED_LENDING_IDS
    .map((id) => [id, lendingTracked.results[id]])
    .filter(([, r]) => !r?.ok || r.data.totalSupplied === null || r.data.totalSupplied === undefined)
    .map(([id, r]) => ({ id, name: PROTOCOLS.find((p) => p.id === id)?.name || id, reason: !r?.ok ? (r?.error?.message || "fetch failed") : (r.data.totalSuppliedUnavailableReason || "supplied unavailable") }));
  const lendingTrackedTotal = lendingTrackedOkEntries.reduce((s, [, r]) => s + r.data.totalSupplied, 0);
  const lendingMarketShare = (totalSuppliedOk && lendingTrackedOkEntries.length >= 2 && lendingTrackedTotal > 0)
    ? (totalSupplied / lendingTrackedTotal) * 100 : null;
  const lendingTrackedNames = lendingTrackedOkEntries.map(([id]) => PROTOCOLS.find((p) => p.id === id)?.name || id);
  const lendingShareHistory = useDailySnapshotHistory(`dashboard:lendingShareHistory:${protocol.id}`, lendingMarketShare, lendingMarketShare !== null);
  const lendingShare7dChange = seriesChange(lendingShareHistory, 7);

  const mcapToSupplied = mcap && totalSupplied ? mcap / totalSupplied : null;
  const fdvToSupplied = fdv && totalSupplied ? fdv / totalSupplied : null;
  const revenueYield = (rev !== null && totalSupplied) ? ((rev * 365) / totalSupplied) * 100 : null;
  const reserveFactor = (rev !== null && fees) ? (rev / fees) * 100 : null; // proxy: revenue is the protocol's cut of total fees

  const redCount = risksState ? Object.values(risksState).filter((v) => v === "red").length : 0;
  const yellowCount = risksState ? Object.values(risksState).filter((v) => v === "yellow").length : 0;
  const assessedRisks = risksState ? Object.values(risksState).filter((v) => v && v !== "unassessed") : [];
  const riskOk = assessedRisks.length === 0 ? null : assessedRisks.includes("red") ? false : assessedRisks.includes("yellow") ? null : true;

  /* ---------------- THESIS STRENGTH CHECKLIST ---------------- */
  const autoChecklist = isPerpDex ? {
    volumeTrend: directionOf(vol7dChange),
    shareOfTrackedVolume: directionOf(share7dChange),
    feesRevenueTrend: rev7d !== null ? rev7d > 0 : (fees7d !== null ? fees7d > 0 : null),
    openInterestTrend: directionOf(oi7dChange),
    activeTraderTrend: activeTraderTrendManual === "Growing" ? true : activeTraderTrendManual === "Declining" ? false : null,
    liquidityTvlHealth: tvl7d !== null ? tvl7d > 0 : null,
    tokenholderValueAccrual: tokenholderAccrual.level === "Full" ? true : tokenholderAccrual.level === "None" ? false : null,
    valuationAttractive: mcapToTvl !== null ? mcapToTvl < 3 : null,
    riskOk,
  } : isLending ? {
    suppliedAssetsTrend: directionOf(supplied7dChange),
    borrowsTrend: directionOf(borrowed7dChange),
    // "Healthy" utilization sits in a normal band — collapsing (idle
    // liquidity, weak borrow demand) or dangerously high (suppliers may
    // not be able to withdraw) both read as false, not just "not growing".
    utilizationHealthy: utilizationRate === null ? null : (utilizationRate >= 20 && utilizationRate <= 90),
    feesRevenueTrend: rev7d !== null ? rev7d > 0 : (fees7d !== null ? fees7d > 0 : null),
    activeUsersTrend: activeUsersTrendManual === "Growing" ? true : activeUsersTrendManual === "Declining" ? false : null,
    netFlowsPositive: netFlows7d !== null ? netFlows7d > 0 : null,
    // Bad debt: absence of data is unknown, NEVER "low/healthy". Only a
    // manually-confirmed low figure counts as true.
    badDebtLow: badDebt.value === null || badDebt.value === "" ? null : Number(badDebt.value) <= 0,
    lendingMarketShareUp: directionOf(lendingShare7dChange),
    lendingTokenholderAccrual: lendingTokenholderAccrual.level === "Full" ? true : lendingTokenholderAccrual.level === "None" ? false : null,
    // Revenue-based, deliberately NOT Mcap/TVL — a protocol with huge
    // deposits and negligible revenue isn't "cheap" just because that
    // ratio looks low; see the Lending Valuation section's note.
    valuationAttractive: mcapToRev !== null ? mcapToRev < 50 : null,
  } : {
    // L1/L2 — unbuilt template, everything stays unknown.
    transactionsGrowing: null, developerActivityUp: null, stablecoinInflowsUp: null,
    tvlGrowing: (tvl7d !== null ? tvl7d > 0 : null), valuationAttractive: mcapToTvl !== null ? mcapToTvl < 3 : null,
  };
  const effectiveChecklist = checklistDefs.map((c) => {
    const manual = checklistOverride[c.id];
    const auto = autoChecklist[c.id];
    return { ...c, value: manual !== undefined ? manual : auto, isManual: manual !== undefined, hasAuto: auto !== null && auto !== undefined };
  });
  const toggleChecklist = (id) => {
    const current = effectiveChecklist.find((c) => c.id === id).value;
    let next; if (current === true) next = false; else if (current === false) next = null; else next = true;
    const copy = { ...checklistOverride };
    if (next === null && autoChecklist[id] === null) delete copy[id]; else copy[id] = next;
    setChecklistOverride(copy);
  };

  /* ---------------- WEIGHTED SCORE — unknowns reduce Data Coverage, never scored as zero ---------------- */
  const totalWeight = checklistDefs.reduce((s, c) => s + c.weight, 0);
  const known = effectiveChecklist.filter((c) => c.value !== null && c.value !== undefined);
  const knownWeight = known.reduce((s, c) => s + c.weight, 0);
  const dataCoveragePct = totalWeight ? Math.round((knownWeight / totalWeight) * 100) : 0;
  const scoreResult = knownWeight > 0 ? Math.round((100 * known.reduce((s, c) => s + c.weight * (c.value ? 1 : 0), 0)) / knownWeight) : null;

  const criticalDefs = criticalMetricsForCategory(protocol.category);
  const criticalValues = { revenue: rev, volume: volume24h, totalSupplied, outstandingBorrows, badDebt: badDebt.value === null || badDebt.value === "" ? null : Number(badDebt.value) };
  const missingCriticalDefs = criticalDefs.filter((def) => criticalValues[def.id] === null || criticalValues[def.id] === undefined);
  const dataCoverageOk = dataCoveragePct >= 60 && scoreResult !== null;
  const sufficientData = dataCoverageOk && missingCriticalDefs.length === 0;
  const dataCoverageLevel = dataCoveragePct >= 80 ? "High" : dataCoveragePct >= 50 ? "Medium" : "Low";
  const dataCoverageColor = dataCoveragePct >= 80 ? COLORS.green : dataCoveragePct >= 50 ? COLORS.amber : COLORS.red;

  // Source Reliability — a SEPARATE measure from Data Coverage. Coverage
  // asks "how much of the checklist is known"; reliability asks "of the
  // metrics feeding that checklist, how many came from a genuinely live
  // or officially-cached source vs. manual entry". A protocol scored
  // entirely from typed-in numbers can have 100% coverage and still be
  // low-reliability — this keeps that distinction visible.
  const reliabilityChecks = [!!isPerpDex && myVolumeOk, !!isPerpDex && myOiOk, !!data.revSeries, !!data.feesSeries, !!data.tvlSeries, shareOfTracked !== null];
  const sourceReliabilityPct = Math.round((reliabilityChecks.filter(Boolean).length / reliabilityChecks.length) * 100);
  const sourceReliabilityLevel = sourceReliabilityPct >= 80 ? "High" : sourceReliabilityPct >= 50 ? "Medium" : "Low";
  const sourceReliabilityColor = sourceReliabilityPct >= 80 ? COLORS.green : sourceReliabilityPct >= 50 ? COLORS.amber : COLORS.red;

  const positiveDrivers = effectiveChecklist.filter((c) => c.value === true).map((c) => c.label);
  const negativeDrivers = effectiveChecklist.filter((c) => c.value === false).map((c) => c.label);
  const missingInfo = [
    ...missingCriticalDefs.map((d) => `${d.displayName} (critical, ${CATEGORY_LABELS[protocol.category]})`),
    ...effectiveChecklist.filter((c) => c.value === null || c.value === undefined).map((c) => c.label),
  ];

  useEffect(() => {
    if (!sufficientData) return;
    const today = todayStr();
    const last = scoreHistory[scoreHistory.length - 1];
    if (last && last.date === today && last.score === scoreResult) return;
    const withoutToday = scoreHistory.filter((e) => e.date !== today);
    setScoreHistory([...withoutToday, { date: today, score: scoreResult }].slice(-180));
  }, [sufficientData, scoreResult]); // eslint-disable-line
  const priorEntry = useMemo(() => [...scoreHistory].reverse().find((e) => e.date !== todayStr()), [scoreHistory]);
  const trend = scoreResult === null || !priorEntry ? null : scoreResult - priorEntry.score > 3 ? "Improving" : scoreResult - priorEntry.score < -3 ? "Weakening" : "Neutral";
  const trendColor = trend === "Improving" ? COLORS.green : trend === "Weakening" ? COLORS.red : COLORS.sub;
  const driftDelta = scoreHistory.length >= 2 ? scoreResult - scoreHistory[0].score : null;

  const suggestedRec = scoreResult === null ? null : scoreResult >= 75 ? "Add" : scoreResult >= 55 ? "Hold" : scoreResult >= 35 ? "Trim" : "Exit";
  const showRec = sufficientData && suggestedRec !== null;
  const activeRec = recOverride || suggestedRec;
  const REC_STYLE = {
    Add: { emoji: "\ud83d\udfe2", bg: COLORS.greenBg, fg: COLORS.green }, Hold: { emoji: "\ud83d\udfe1", bg: COLORS.amberBg, fg: COLORS.amber },
    Trim: { emoji: "\ud83d\udfe0", bg: "#FFF0E4", fg: "#B35A1E" }, Exit: { emoji: "\ud83d\udd34", bg: COLORS.redBg, fg: COLORS.red },
  };

  /* ---------------- CAPITAL ALLOCATION ---------------- */
  const currentAlloc = allocation.current === "" ? null : Number(allocation.current);
  const targetAlloc = useMemo(() => {
    if (currentAlloc === null || !activeRec) return null;
    if (activeRec === "Add") return Math.min(currentAlloc > 0 ? currentAlloc * 1.3 : 5, 25);
    if (activeRec === "Hold") return currentAlloc;
    if (activeRec === "Trim") return currentAlloc * 0.6;
    if (activeRec === "Exit") return currentAlloc * 0.1;
    return currentAlloc;
  }, [currentAlloc, activeRec]);
  const allocDiff = (currentAlloc !== null && targetAlloc !== null) ? targetAlloc - currentAlloc : null;
  const holdings = allocation.holdings === "" ? null : Number(allocation.holdings);
  const tokensToTrade = (holdings !== null && currentAlloc && allocDiff !== null) ? Math.abs(holdings * (allocDiff / currentAlloc)) : null;
  const tradeValue = tokensToTrade !== null && price ? tokensToTrade * price : null;

  /* ---------------- EARLY WARNINGS — 8 for perp DEX, 11 for Lending ---------------- */
  const warnings = useMemo(() => {
    if (isPerpDex) {
      const w = [];
      if (vol30dChange !== null && vol30dChange < 0) w.push(`Volume declining over 30 days (${fmtPct(vol30dChange)}).`);
      if (share7dChange !== null && share7dChange < 0) w.push(`Share of tracked perpetual-DEX volume is falling (${fmtPct(share7dChange)} over 7D).`);
      if (oi7dChange !== null && vol7dChange !== null && oi7dChange < 0 && oi7dChange < vol7dChange) w.push(`Open interest is falling faster than volume (OI ${fmtPct(oi7dChange)} vs volume ${fmtPct(vol7dChange)}).`);
      if ((fees7d !== null && fees7d < 0) || (rev7d !== null && rev7d < 0)) w.push("Fees or revenue declining over 7 days.");
      if (activeTraderTrendManual === "Declining") w.push("Active traders reported declining (manual entry).");
      if (tvl7d !== null && tvl7d < 0) w.push(`Liquidity/TVL weakening (${fmtPct(tvl7d)} over 7D).`);
      if (risksState?.tokenInflation === "red") w.push("Token inflation / unlock pressure flagged as a concern in the Risk Monitor.");
      competitorGrowth.forEach((c) => {
        if (vol7dChange !== null && c.d7 - vol7dChange > 20 && c.d7 > 0) w.push(`${c.name} is growing materially faster (${fmtPct(c.d7)} vs your ${fmtPct(vol7dChange)}, both 7D volume).`);
      });
      return w;
    }
    if (isLending) {
      const w = [];
      if (supplied7dChange !== null && supplied7dChange < 0) w.push(`Supplied assets declining over 7 days (${fmtPct(supplied7dChange)}).`);
      if (borrowed7dChange !== null && borrowed7dChange < 0) w.push(`Outstanding borrows declining over 7 days (${fmtPct(borrowed7dChange)}).`);
      if (utilizationRate !== null && utilizationRate < 10) w.push(`Utilization has collapsed to ${utilizationRate.toFixed(1)}% — supplied liquidity is largely idle.`);
      if (utilizationRate !== null && utilizationRate > 95) w.push(`Utilization is dangerously high at ${utilizationRate.toFixed(1)}% — suppliers may struggle to withdraw.`);
      if (netFlows7d !== null && totalSupplied && Math.abs(netFlows7d) / totalSupplied > 0.1 && netFlows7d < 0) w.push(`Material withdrawals this week (≈${fmtUSD(Math.abs(netFlows7d))}, >10% of supplied assets).`);
      if (badDebt.value !== null && badDebt.value !== "" && Number(badDebt.value) > 0) w.push(`Bad debt reported at ${fmtUSD(Number(badDebt.value))} — manually entered, not auto-detected.`);
      if (liquidations.value !== null && liquidations.value !== "" && totalSupplied && Number(liquidations.value) / totalSupplied > 0.02) w.push("Liquidation volume this period exceeds 2% of supplied assets.");
      if (collateralConcentration.value !== null && Number(collateralConcentration.value) > 50) w.push(`Collateral concentration is high (${collateralConcentration.value}% in the largest asset).`);
      if (stablecoinExposure.value !== null && Number(stablecoinExposure.value) > 70) w.push(`High stablecoin exposure (${stablecoinExposure.value}%) — a depeg event would hit this protocol hard.`);
      if (rev7d !== null && rev7d < 0) w.push("Revenue declining over 7 days.");
      if (lendingShare7dChange !== null && lendingShare7dChange < 0) w.push(`Share of tracked lending market is falling (${fmtPct(lendingShare7dChange)} over 7D).`);
      return w;
    }
    return [];
  }, [isPerpDex, isLending, vol30dChange, share7dChange, oi7dChange, vol7dChange, fees7d, rev7d, activeTraderTrendManual, tvl7d, risksState, competitorGrowth,
      supplied7dChange, borrowed7dChange, utilizationRate, netFlows7d, totalSupplied, badDebt.value, liquidations.value, collateralConcentration.value, stablecoinExposure.value, lendingShare7dChange]);

  const logSuggestion = useMemo(() => {
    const deltas = [
      { label: `Revenue ${fmtPct(rev7d)} over 7 days`, v: rev7d }, { label: `Fees ${fmtPct(fees7d)} over 7 days`, v: fees7d },
      { label: `Volume ${fmtPct(vol7dChange)} over 7 days`, v: vol7dChange }, { label: `TVL ${fmtPct(tvl7d)} over 7 days`, v: tvl7d },
    ].filter((d) => d.v !== null && d.v !== undefined);
    const improved = deltas.filter((d) => d.v > 2).sort((a, b) => b.v - a.v)[0];
    const worsened = deltas.filter((d) => d.v < -2).sort((a, b) => a.v - b.v)[0];
    return { improved: improved ? improved.label : "", worsened: worsened ? worsened.label : "" };
  }, [rev7d, fees7d, vol7dChange, tvl7d]);

  const anyProviderError = Object.values(data.errors || {}).some(Boolean);

  const volumeInfo = {
    value: volume24h, d7: vol7dChange, d30: vol30dChange,
    momentum: classifyMomentum(vol7dChange, vol30dChange),
    source: volumeSource, lastUpdate: data.updatedAt,
    status: computeMetricStatus({ applicable: isPerpDex, automatic: true, fetchAttempted: isTracked, fetchOk: myVolumeOk, cached: false, lastGoodAt: volumeHistory.length ? Date.now() : null, updateFrequency: "daily" }),
    unavailableReason: volumeUnavailableReason,
  };
  const oiInfo = {
    value: openInterestNow, d7: oi7dChange, d30: oi30dChange,
    momentum: classifyMomentum(oi7dChange, oi30dChange),
    source: myOiOk ? myTrackedEntry.data.source : (manualOi !== null ? "Manual entry" : null), lastUpdate: data.updatedAt,
    status: computeMetricStatus({ applicable: isPerpDex, automatic: true, fetchAttempted: isTracked, fetchOk: myOiOk, cached: false, lastGoodAt: oiHistory.length ? Date.now() : null, updateFrequency: "daily" }),
  };
  const shareInfo = {
    value: shareOfTracked, d7: share7dChange,
    momentum: classifyMomentum(share7dChange, seriesChange(shareHistory, 30)),
    source: trackedNames.length ? `Tracked set: ${trackedNames.join(", ")}` : null, lastUpdate: data.updatedAt,
    status: computeMetricStatus({ applicable: isPerpDex, automatic: true, fetchAttempted: isTracked, fetchOk: shareOfTracked !== null, cached: false, lastGoodAt: null, updateFrequency: "daily" }),
  };
  const revenueInfo = {
    value: rev, d7: rev7d, d30: rev30d, d90: rev90d, series: data.revSeries,
    momentum: classifyMomentum(rev7d, rev30d),
    source: "DeFiLlama", lastUpdate: data.updatedAt,
    status: computeMetricStatus({ applicable: true, automatic: true, fetchAttempted: true, fetchOk: !!data.revSeries, cached: data.cached?.revenue, lastGoodAt: data.revSeries ? Date.now() : null, updateFrequency: "daily" }),
  };
  const feesInfo = {
    value: fees, d7: fees7d, d30: fees30d, d90: fees90d, series: data.feesSeries,
    momentum: classifyMomentum(fees7d, fees30d),
    source: "DeFiLlama", lastUpdate: data.updatedAt,
    status: computeMetricStatus({ applicable: true, automatic: true, fetchAttempted: true, fetchOk: !!data.feesSeries, cached: data.cached?.fees, lastGoodAt: data.feesSeries ? Date.now() : null, updateFrequency: "daily" }),
  };
  const tvlInfo = {
    value: tvl, d7: tvl7d, d30: tvl30d, d90: tvl90d, series: data.tvlSeries,
    momentum: classifyMomentum(tvl7d, tvl30d),
    source: "DeFiLlama", lastUpdate: data.updatedAt,
    status: computeMetricStatus({ applicable: true, automatic: true, fetchAttempted: true, fetchOk: !!data.tvlSeries, cached: data.cached?.tvl, lastGoodAt: data.tvlSeries ? Date.now() : null, updateFrequency: "daily" }),
  };

  return (
    <div className="min-h-screen w-full" style={{ background: "#FFFFFF", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div className="border-b" style={{ borderColor: COLORS.line }}>
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: COLORS.navy }}>CGD Capital Research</div>
            <div className="text-[11px]" style={{ color: COLORS.sub }}>Protocol Investment Dashboard · V6 (Perpetual DEX template)</div>
          </div>
          <div className="relative">
            <button onClick={() => setProtoMenuOpen((v) => !v)} className="flex items-center gap-1.5 border rounded-md px-3 py-1.5 text-sm font-medium" style={{ borderColor: COLORS.line }}>{protocol.name} <ChevronDown size={14} /></button>
            {protoMenuOpen && (
              <div className="absolute right-0 mt-1 bg-white border rounded-md shadow-sm z-10 min-w-[180px]" style={{ borderColor: COLORS.line }}>
                {PROTOCOLS.map((p) => <button key={p.id} onClick={() => { setProtocolId(p.id); setProtoMenuOpen(false); }} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50">{p.name} <span className="text-xs" style={{ color: COLORS.sub }}>· {CATEGORY_LABELS[p.category]}</span></button>)}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-6 flex flex-col gap-4">

        {anyProviderError && (
          <div className="rounded-lg px-4 py-3 text-sm flex items-start gap-2" style={{ background: COLORS.redBg, color: COLORS.red }}>
            <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
            <div>One or more data sources failed this refresh. Expand <strong>Data Source Diagnostics</strong> at the bottom for the exact URL, status code and cause.</div>
          </div>
        )}

        {/* 1. EXECUTIVE SUMMARY */}
        <CollapsibleSection id="executive-summary" title="Executive Summary" subtitle={`${protocol.name} · ${CATEGORY_LABELS[protocol.category]}`} defaultOpen={true}>
          <div className="flex flex-wrap items-start justify-between gap-6 mb-4">
            <div className="flex items-center gap-3">
              {cg?.image && <img src={cg.image} alt="" className="w-9 h-9 rounded-full" />}
              <div>
                <div className="flex items-center gap-2"><h1 className="text-lg font-semibold" style={{ color: COLORS.ink }}>{cg?.name || protocol.name}</h1><StatusPill status={cg ? "Live" : "Failed"} /></div>
                <p className="text-xs" style={{ color: COLORS.sub }}>Updated {data.updatedAt ? data.updatedAt.toLocaleTimeString() : "…"}{data.loading ? " · refreshing…" : ""}</p>
              </div>
            </div>
            <button onClick={() => { data.reload(); tracked.reload(); }} className="flex items-center gap-1.5 text-xs font-medium border rounded-md px-2.5 py-1.5" style={{ borderColor: COLORS.line, color: COLORS.sub }}><RefreshCw size={13} className={data.loading ? "animate-spin" : ""} /> Refresh</button>
          </div>

          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
            <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Price</div><div className="text-lg font-mono tabular-nums">{price ? fmtUSD(price, { small: true }) : "—"}</div></div>
            <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Market Cap</div><div className="text-lg font-mono tabular-nums">{fmtUSD(mcap)}</div></div>
            <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>FDV</div><div className="text-lg font-mono tabular-nums">{fmtUSD(fdv)}</div></div>
            <div>
              <div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Investment Score</div>
              <div className="text-lg font-mono tabular-nums">{sufficientData ? <>{scoreResult}<span className="text-xs" style={{ color: COLORS.sub }}>/100</span></> : <span className="text-sm font-sans font-medium" style={{ color: COLORS.amber }}>Insufficient data</span>}</div>
            </div>
            <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Trend</div><div className="text-lg font-medium" style={{ color: trend ? trendColor : COLORS.sub }}>{trend || "—"}</div></div>
          </div>
        </CollapsibleSection>

        {/* 2. RECOMMENDATION AND CONFIDENCE */}
        <CollapsibleSection id="recommendation" title="Recommendation and Confidence" defaultOpen={true}>
          {showRec || forceShowRec ? (
            <>
              <div className="rounded-lg border-l-4 px-4 py-3 mb-4" style={{ borderColor: REC_STYLE[activeRec].fg, background: COLORS.panel }}>
                <div className="text-sm font-semibold mb-2" style={{ color: COLORS.ink }}>Recommendation: {activeRec.toUpperCase()}</div>
                {positiveDrivers.length > 0 && (
                  <div className="mb-2"><span className="text-xs font-semibold uppercase" style={{ color: COLORS.green }}>Positive drivers</span>
                    <ul className="text-sm mt-0.5">{positiveDrivers.map((d, i) => <li key={i}>• {d}</li>)}</ul></div>
                )}
                {negativeDrivers.length > 0 && (
                  <div className="mb-2"><span className="text-xs font-semibold uppercase" style={{ color: COLORS.red }}>Negative drivers</span>
                    <ul className="text-sm mt-0.5">{negativeDrivers.map((d, i) => <li key={i}>• {d}</li>)}</ul></div>
                )}
                {missingInfo.length > 0 && (
                  <div><span className="text-xs font-semibold uppercase" style={{ color: COLORS.sub }}>Missing information</span>
                    <ul className="text-sm mt-0.5" style={{ color: COLORS.sub }}>{missingInfo.map((d, i) => <li key={i}>• {d}</li>)}</ul></div>
                )}
              </div>

              <div className="rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 mb-4" style={{ background: REC_STYLE[activeRec].bg }}>
                <div className="flex items-center gap-3">
                  <span className="text-3xl leading-none">{REC_STYLE[activeRec].emoji}</span>
                  <div>
                    <div className="text-xl font-bold" style={{ color: REC_STYLE[activeRec].fg }}>{activeRec}</div>
                    <div className="text-xs" style={{ color: REC_STYLE[activeRec].fg }}>
                      {recOverride ? "Your call" : "Suggested from score"}{recOverride && recOverride !== suggestedRec ? ` · model suggests ${suggestedRec}` : scoreResult !== null ? ` · score ${scoreResult}/100` : ""}
                      {!sufficientData ? " · shown despite incomplete data, by your request" : ""}
                    </div>
                  </div>
                </div>
                <div className="flex gap-1.5">{["Add", "Hold", "Trim", "Exit"].map((r) => (
                  <button key={r} onClick={() => setRecOverride(r === suggestedRec ? null : r)} className="text-xs font-medium px-2.5 py-1.5 rounded-md border" style={{ borderColor: r === activeRec ? REC_STYLE[activeRec].fg : COLORS.line, color: r === activeRec ? REC_STYLE[activeRec].fg : COLORS.sub, background: "white" }}>{r}</button>
                ))}</div>
              </div>
            </>
          ) : (
            <div className="rounded-lg p-4 mb-4" style={{ background: COLORS.gray }}>
              <div className="flex items-center gap-2 text-sm font-medium mb-1" style={{ color: COLORS.ink }}><AlertCircle size={16} color={COLORS.amber} /> Recommendation withheld</div>
              {missingCriticalDefs.length > 0 ? (
                <p className="text-sm" style={{ color: COLORS.sub }}>Critical metric{missingCriticalDefs.length > 1 ? "s" : ""} missing for a {CATEGORY_LABELS[protocol.category]}: {missingCriticalDefs.map((d) => d.displayName).join(", ")}. These are hard requirements regardless of data coverage.</p>
              ) : (
                <p className="text-sm" style={{ color: COLORS.sub }}>Data coverage is {dataCoveragePct}% (need 60%). Not enough of the weighted checklist is known yet.</p>
              )}
              <button onClick={() => setForceShowRec(true)} className="text-xs font-medium mt-2 underline" style={{ color: COLORS.navy }}>Show a recommendation anyway</button>
            </div>
          )}

          <div className="flex items-center gap-6 flex-wrap">
            <div>
              <span className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Data Coverage</span>
              <div className="text-lg font-medium" style={{ color: dataCoverageColor }}>{dataCoverageLevel} <span className="text-xs font-mono">({dataCoveragePct}%)</span></div>
              <p className="text-[11px]" style={{ color: COLORS.sub }}>How much of the weighted checklist is known</p>
            </div>
            <div>
              <span className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Source Reliability</span>
              <div className="text-lg font-medium" style={{ color: sourceReliabilityColor }}>{sourceReliabilityLevel} <span className="text-xs font-mono">({sourceReliabilityPct}%)</span></div>
              <p className="text-[11px]" style={{ color: COLORS.sub }}>Share of feeding metrics from a live/official source, not manual entry</p>
            </div>
            <div>
              <span className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Investment Conviction</span>
              <select value={investmentConviction} onChange={(e) => setInvestmentConviction(e.target.value)} className="block mt-0.5 border rounded px-2 py-1 text-sm font-medium" style={{ borderColor: COLORS.line }}>
                {["Not set", "Low", "Medium", "High"].map((o) => <option key={o}>{o}</option>)}
              </select>
              <p className="text-[11px]" style={{ color: COLORS.sub }}>Your own judgment — deliberately not computed from the data above</p>
            </div>
          </div>

          {scoreHistory.length >= 2 && (
            <div className="mt-4 pt-4 border-t" style={{ borderColor: COLORS.line }}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Thesis Drift — conviction over time</span>
                <span className="text-xs font-mono" style={{ color: pctColor(driftDelta) }}>{driftDelta !== null ? (driftDelta >= 0 ? "+" : "") + driftDelta + " pts since " + scoreHistory[0].date : ""}</span>
              </div>
              <div className="h-12 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={scoreHistory.map((e, i) => ({ i, score: e.score }))}><Line type="monotone" dataKey="score" stroke={COLORS.navy} strokeWidth={1.5} dot={false} /></LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </CollapsibleSection>

        {/* 3. EARLY WARNINGS */}
        <CollapsibleSection id="early-warnings" title="Early Warnings" defaultOpen={true} badge={warnings.length > 0 ? <span className="text-xs font-mono" style={{ color: COLORS.red }}>{warnings.length}</span> : null}>
          {warnings.length === 0 ? (
            <p className="text-sm" style={{ color: COLORS.sub }}>Nothing tripped right now.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm" style={{ color: COLORS.ink }}>{warnings.map((w, i) => <li key={i} className="flex items-start gap-1.5"><AlertTriangle size={14} color={COLORS.red} className="mt-0.5 flex-shrink-0" /> {w}</li>)}</ul>
          )}
        </CollapsibleSection>

        {/* 4. THESIS STRENGTH */}
        <CollapsibleSection id="thesis-strength" title="Thesis Strength">
          <p className="text-xs mb-4" style={{ color: COLORS.sub }}>Facts are raw data. Interpretation is judgment, weighted into the score above. Tap a row to override.</p>
          <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide mb-1" style={{ color: COLORS.sub }}>Facts</div>
              <div className="flex flex-col divide-y" style={{ borderColor: COLORS.line }}>
                <FactRow label="Revenue (7D)" value="" d={rev7d} />
                <FactRow label="Fees (7D)" value="" d={fees7d} />
                <FactRow label="Volume (7D)" value="" d={vol7dChange} />
                <FactRow label="Open interest (7D)" value="" d={oi7dChange} />
                <FactRow label="TVL (7D)" value="" d={tvl7d} />
                <FactRow label="Share of tracked volume" value={shareOfTracked !== null ? shareOfTracked.toFixed(1) + "%" : "—"} />
              </div>
            </div>
            <div className="rounded-md p-3" style={{ background: COLORS.panel }}>
              <div className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: COLORS.sub }}>Interpretation ({(checklistDefs.reduce((s, c) => s + c.weight, 0) * 100).toFixed(0)}% weighted)</div>
              <div className="flex flex-col divide-y" style={{ borderColor: COLORS.line }}>
                {effectiveChecklist.map((c) => (
                  <button key={c.id} onClick={() => toggleChecklist(c.id)} className="flex items-center justify-between py-2 text-left">
                    <span className="text-sm" style={{ color: COLORS.ink }}>{c.label} <span className="text-[10px]" style={{ color: COLORS.sub }}>({(c.weight * 100).toFixed(0)}%)</span>{c.isManual ? <span className="text-[10px] ml-1" style={{ color: COLORS.amber }}>(manual)</span> : !c.hasAuto ? <span className="text-[10px] ml-1" style={{ color: COLORS.sub }}>(tap to set)</span> : null}</span>
                    <span className="text-lg">{c.value === true ? "\u2705" : c.value === false ? "\u274c" : "—"}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </CollapsibleSection>

        {/* 5. KEY BUSINESS METRICS */}
        <CollapsibleSection id="key-metrics" title="Key Business Metrics">
          {isPerpDex && (
            <>
              <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <MetricCard metricId="volume" info={volumeInfo}
                  editableValue={myVolumeOk ? undefined : manualVolumeOI.volume}
                  onEditValue={myVolumeOk ? undefined : (v) => setManualVolumeOI({ ...manualVolumeOI, volume: v })} />
                <MetricCard metricId="marketShare" info={shareInfo} />
                <MetricCard metricId="openInterest" info={oiInfo}
                  editableValue={myOiOk ? undefined : manualVolumeOI.oi}
                  onEditValue={myOiOk ? undefined : (v) => setManualVolumeOI({ ...manualVolumeOI, oi: v })} />
                <MetricCard metricId="revenue" info={revenueInfo} />
                <MetricCard metricId="fees" info={feesInfo} />
                <MetricCard metricId="tvl" info={tvlInfo} />
              </div>
              {protocol.tvlMeaning && <p className="text-xs mt-2" style={{ color: COLORS.sub }}><strong>What TVL means here:</strong> {protocol.tvlMeaning}</p>}

              <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <MetricCard metricId="dailyActiveTraders"
                  info={{ value: duneDailyTraders.ok ? duneDailyTraders.value : (dailyTraders.value ? Number(dailyTraders.value) : null), status: duneDailyTraders.ok ? "Live" : "Manual", source: duneDailyTraders.ok ? "Dune" : undefined }}
                  editableValue={duneDailyTraders.ok ? undefined : dailyTraders.value ?? ""} onEditValue={duneDailyTraders.ok ? undefined : (v) => setDailyTraders({ value: v })} />
                <MetricCard metricId="activeTraders7d"
                  info={{ value: duneTraders7d.ok ? duneTraders7d.value : (traders7d.value ? Number(traders7d.value) : null), status: duneTraders7d.ok ? "Live" : "Manual", source: duneTraders7d.ok ? "Dune" : undefined }}
                  editableValue={duneTraders7d.ok ? undefined : traders7d.value ?? ""} onEditValue={duneTraders7d.ok ? undefined : (v) => setTraders7d({ value: v })} />
                <MetricCard metricId="activeTraders30d"
                  info={{ value: duneTraders30d.ok ? duneTraders30d.value : (traders30d.value ? Number(traders30d.value) : null), status: duneTraders30d.ok ? "Live" : "Manual", source: duneTraders30d.ok ? "Dune" : undefined }}
                  editableValue={duneTraders30d.ok ? undefined : traders30d.value ?? ""} onEditValue={duneTraders30d.ok ? undefined : (v) => setTraders30d({ value: v })} />
                <div className="bg-white border rounded-lg p-4 flex flex-col gap-2" style={{ borderColor: COLORS.line }}>
                  <span className="text-xs font-medium uppercase tracking-wide" style={{ color: COLORS.sub }}>Active trader trend</span>
                  <select value={activeTraderTrendManual} onChange={(e) => setActiveTraderTrendManual(e.target.value)} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }}>
                    {["Unknown", "Growing", "Flat", "Declining"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <p className="text-[11px]" style={{ color: COLORS.sub }}>Trend stays manual regardless — the daily/7D/30D counts above can come from Dune once configured (see .env.example), but this trend call is your own read on the numbers.</p>
                </div>
              </div>

              <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <MetricCard metricId="volumeToTvl" info={{ value: volumeToTvl, status: volumeToTvl !== null ? "Live" : "Failed" }} valueOverride={volumeToTvl !== null ? volumeToTvl.toFixed(2) + "x" : "—"} />
                <MetricCard metricId="revenueToFeesConversion" info={{ value: revenueToFeesConversion, status: revenueToFeesConversion !== null ? "Live" : "Failed" }} valueOverride={revenueToFeesConversion !== null ? revenueToFeesConversion.toFixed(1) + "%" : "—"} />
                <div className="bg-white border rounded-lg p-4 flex flex-col gap-2" style={{ borderColor: COLORS.line }}>
                  <span className="text-xs font-medium uppercase tracking-wide" style={{ color: COLORS.sub }}>Tokenholder value accrual</span>
                  <select value={tokenholderAccrual.level} onChange={(e) => setTokenholderAccrual({ ...tokenholderAccrual, level: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }}>
                    {["Unknown", "None", "Partial", "Full"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <input placeholder="Note (e.g. buyback program, staking rewards)" value={tokenholderAccrual.note} onChange={(e) => setTokenholderAccrual({ ...tokenholderAccrual, note: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }} />
                </div>
                <MetricCard metricId="liquidityConcentration" info={{ value: liquidityConcentration.value ? Number(liquidityConcentration.value) : null, status: "Manual" }} editableValue={liquidityConcentration.value ?? ""} onEditValue={(v) => setLiquidityConcentration({ value: v })} />
              </div>
            </>
          )}

          {isLending && (
            <>
              <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <MetricCard metricId="totalSupplied"
                  info={{ value: totalSupplied, d7: supplied7dChange, d30: supplied30dChange, d90: supplied90dChange, momentum: classifyMomentum(supplied7dChange, supplied30dChange), source: totalSuppliedOk ? myLendingEntry.data.source : (manualSupplied !== null ? "Manual entry" : null), lastUpdate: data.updatedAt, status: computeMetricStatus({ applicable: true, automatic: true, fetchAttempted: isLendingTracked, fetchOk: totalSuppliedOk, cached: false, lastGoodAt: suppliedHistory.length ? Date.now() : null, updateFrequency: "daily" }), unavailableReason: suppliedUnavailableReason }}
                  editableValue={totalSuppliedOk ? undefined : manualSupplyBorrow.supplied} onEditValue={totalSuppliedOk ? undefined : (v) => setManualSupplyBorrow({ ...manualSupplyBorrow, supplied: v })} />
                <MetricCard metricId="outstandingBorrows"
                  info={{ value: outstandingBorrows, d7: borrowed7dChange, d30: borrowed30dChange, momentum: classifyMomentum(borrowed7dChange, borrowed30dChange), source: outstandingBorrowsOk ? myLendingEntry.data.source : (manualBorrowed !== null ? "Manual entry" : null), lastUpdate: data.updatedAt, status: computeMetricStatus({ applicable: true, automatic: true, fetchAttempted: isLendingTracked, fetchOk: outstandingBorrowsOk, cached: false, lastGoodAt: borrowedHistory.length ? Date.now() : null, updateFrequency: "daily" }) }}
                  editableValue={outstandingBorrowsOk ? undefined : manualSupplyBorrow.borrowed} onEditValue={outstandingBorrowsOk ? undefined : (v) => setManualSupplyBorrow({ ...manualSupplyBorrow, borrowed: v })} />
                <MetricCard metricId="utilizationRate"
                  info={{ value: utilizationRate, d7: util7dChange, d30: util30dChange, momentum: classifyMomentum(util7dChange, util30dChange), source: "derived (borrows ÷ supplied)", lastUpdate: data.updatedAt, status: utilizationRate !== null ? "Live" : "Failed" }}
                  valueOverride={utilizationRate !== null ? utilizationRate.toFixed(1) + "%" : "—"} />
                <MetricCard metricId="netFlows"
                  info={{ value: netFlows7d, source: "derived (Δ supplied, 7D — includes price effects, see note)", lastUpdate: data.updatedAt, status: netFlows7d !== null ? "Live" : "Failed" }} />
                <MetricCard metricId="lendingRevenue" info={revenueInfo} />
                <MetricCard metricId="lendingFees" info={feesInfo} />
              </div>
              <p className="text-xs mt-2" style={{ color: COLORS.sub }}>
                <strong>TVL vs. Total Supplied:</strong> {protocol.tvlMeaning} <strong>Net Flows</strong> is the $ change in supplied assets — it cannot fully separate token-price movement from genuine deposits/withdrawals without unit-level data, which isn't available from this source.
              </p>

              <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <MetricCard metricId="activeSuppliers" info={{ value: suppliers7d.value ? Number(suppliers7d.value) : null, status: "Manual" }} editableValue={suppliers7d.value ?? ""} onEditValue={(v) => setSuppliers7d({ value: v })} />
                <MetricCard metricId="activeSuppliers" info={{ value: suppliers30d.value ? Number(suppliers30d.value) : null, status: "Manual" }} editableValue={suppliers30d.value ?? ""} onEditValue={(v) => setSuppliers30d({ value: v })} />
                <MetricCard metricId="activeBorrowers" info={{ value: borrowers7d.value ? Number(borrowers7d.value) : null, status: "Manual" }} editableValue={borrowers7d.value ?? ""} onEditValue={(v) => setBorrowers7d({ value: v })} />
                <MetricCard metricId="activeBorrowers" info={{ value: borrowers30d.value ? Number(borrowers30d.value) : null, status: "Manual" }} editableValue={borrowers30d.value ?? ""} onEditValue={(v) => setBorrowers30d({ value: v })} />
              </div>
              <p className="text-xs mt-1" style={{ color: COLORS.sub }}>Above: 7D unique then 30D unique, for suppliers then borrowers — each period explicitly labeled per the spec, never a bare "active users" figure.</p>
              <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <div className="bg-white border rounded-lg p-4 flex flex-col gap-2" style={{ borderColor: COLORS.line }}>
                  <span className="text-xs font-medium uppercase tracking-wide" style={{ color: COLORS.sub }}>Active users trend</span>
                  <select value={activeUsersTrendManual} onChange={(e) => setActiveUsersTrendManual(e.target.value)} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }}>
                    {["Unknown", "Growing", "Flat", "Declining"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <MetricCard metricId="liquidations" info={{ value: liquidations.value ? Number(liquidations.value) : null, status: "Manual" }} editableValue={liquidations.value ?? ""} onEditValue={(v) => setLiquidations({ value: v })} />
                <MetricCard metricId="badDebt" info={{ value: badDebt.value !== null && badDebt.value !== "" ? Number(badDebt.value) : null, status: "Manual" }} editableValue={badDebt.value ?? ""} onEditValue={(v) => setBadDebt({ value: v })} />
                <MetricCard metricId="reserveFactor" info={{ value: reserveFactor, status: reserveFactor !== null ? "Live" : "Failed" }} valueOverride={reserveFactor !== null ? reserveFactor.toFixed(1) + "%" : "—"} />
              </div>
              <p className="text-xs mt-1" style={{ color: COLORS.amber }}>Bad debt has no free automated source and is never assumed zero — it stays "—" (unknown) until you enter it, and that absence reduces Data Coverage below.</p>

              <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <MetricCard metricId="collateralConcentration" info={{ value: collateralConcentration.value ? Number(collateralConcentration.value) : null, status: "Manual" }} editableValue={collateralConcentration.value ?? ""} onEditValue={(v) => setCollateralConcentration({ value: v })} />
                <MetricCard metricId="chainConcentration" info={{ value: chainConcentrationPct, source: chainConcentrationTop ? `DeFiLlama (top chain: ${chainConcentrationTop})` : null, status: chainConcentrationPct !== null ? "Live" : "Failed" }} valueOverride={chainConcentrationPct !== null ? chainConcentrationPct.toFixed(1) + "%" : "—"} />
                <MetricCard metricId="stablecoinExposure" info={{ value: stablecoinExposure.value ? Number(stablecoinExposure.value) : null, status: "Manual" }} editableValue={stablecoinExposure.value ?? ""} onEditValue={(v) => setStablecoinExposure({ value: v })} />
                <div className="bg-white border rounded-lg p-4 flex flex-col gap-2" style={{ borderColor: COLORS.line }}>
                  <span className="text-xs font-medium uppercase tracking-wide" style={{ color: COLORS.sub }}>Tokenholder value accrual</span>
                  <select value={lendingTokenholderAccrual.level} onChange={(e) => setLendingTokenholderAccrual({ ...lendingTokenholderAccrual, level: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }}>
                    {["Unknown", "None", "Partial", "Full"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <input placeholder="Note (e.g. safety module, staking)" value={lendingTokenholderAccrual.note} onChange={(e) => setLendingTokenholderAccrual({ ...lendingTokenholderAccrual, note: e.target.value })} className="border rounded px-2 py-1.5 text-sm" style={{ borderColor: COLORS.line }} />
                </div>
              </div>
            </>
          )}

          {!isPerpDex && !isLending && <p className="text-sm" style={{ color: COLORS.sub }}>No template built yet for {CATEGORY_LABELS[protocol.category]}.</p>}
        </CollapsibleSection>

        {/* 6. VALUATION */}
        <CollapsibleSection id="valuation" title="Valuation">
          {isPerpDex && (
            <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
              <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Mcap / TVL</div><div className="text-sm font-mono tabular-nums">{mcapToTvl ? mcapToTvl.toFixed(2) + "x" : "—"}</div></div>
              <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>FDV / TVL</div><div className="text-sm font-mono tabular-nums">{fdvToTvl ? fdvToTvl.toFixed(2) + "x" : "—"}</div></div>
              <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Mcap / Revenue (ann.)</div><div className="text-sm font-mono tabular-nums">{mcapToRev ? mcapToRev.toFixed(1) + "x" : "—"}</div></div>
              <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>FDV / Revenue (ann.)</div><div className="text-sm font-mono tabular-nums">{fdvToRev ? fdvToRev.toFixed(1) + "x" : "—"}</div></div>
            </div>
          )}
          {isLending && (
            <>
              <p className="text-xs mb-3" style={{ color: COLORS.sub }}>Revenue-based multiples are shown alongside supplied-assets multiples deliberately — a large TVL with negligible revenue is not "cheap" just because Mcap/Supplied looks low.</p>
              <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
                <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Mcap / Revenue (ann.)</div><div className="text-sm font-mono tabular-nums">{mcapToRev ? mcapToRev.toFixed(1) + "x" : "—"}</div></div>
                <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>FDV / Revenue (ann.)</div><div className="text-sm font-mono tabular-nums">{fdvToRev ? fdvToRev.toFixed(1) + "x" : "—"}</div></div>
                <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Mcap / Supplied</div><div className="text-sm font-mono tabular-nums">{mcapToSupplied ? mcapToSupplied.toFixed(3) + "x" : "—"}</div></div>
                <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>FDV / Supplied</div><div className="text-sm font-mono tabular-nums">{fdvToSupplied ? fdvToSupplied.toFixed(3) + "x" : "—"}</div></div>
                <div><div className="text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>Revenue Yield (ann.)</div><div className="text-sm font-mono tabular-nums">{revenueYield !== null ? revenueYield.toFixed(2) + "%" : "—"}</div></div>
              </div>
            </>
          )}
          {!isPerpDex && !isLending && <p className="text-sm" style={{ color: COLORS.sub }}>No valuation template built yet for {CATEGORY_LABELS[protocol.category]}.</p>}
        </CollapsibleSection>

        {/* 7. COMPETITIVE POSITION */}
        <CollapsibleSection id="competitive-position" title="Competitive Position">
          {isPerpDex && <TrackedComparison tracked={tracked} loading={tracked.loading} reload={tracked.reload} protocolId={protocol.id} />}
          {isLending && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs" style={{ color: COLORS.sub }}>
                  Tracked set: {TRACKED_LENDING_IDS.map((id) => PROTOCOLS.find((p) => p.id === id)?.name).join(", ")} — NOT the full lending category. Share denominator uses only protocols with a valid supplied-assets reading: {lendingTrackedNames.length ? lendingTrackedNames.join(", ") : "none currently"} (Σ = {fmtUSD(lendingTrackedTotal)}).
                </p>
                <button onClick={() => lendingTracked.reload()} className="p-1.5 rounded hover:bg-gray-100 flex-shrink-0"><RefreshCw size={14} color={COLORS.sub} className={lendingTracked.loading ? "animate-spin" : ""} /></button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left border-b" style={{ borderColor: COLORS.line }}>{["Protocol", "Supplied Assets", "Share of tracked", "Borrows", "Utilization", "Status"].map((h) => <th key={h} className="py-2 font-medium text-xs uppercase tracking-wide" style={{ color: COLORS.sub }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {TRACKED_LENDING_IDS.map((id) => {
                      const r = lendingTracked.results[id];
                      const name = PROTOCOLS.find((p) => p.id === id)?.name || id;
                      const valid = r?.ok && r.data.totalSupplied !== null && r.data.totalSupplied !== undefined;
                      const util = valid && r.data.borrowed !== null ? (r.data.borrowed / r.data.totalSupplied) * 100 : null;
                      return (
                        <tr key={id} className="border-b last:border-0" style={{ borderColor: COLORS.line, background: id === protocol.id ? COLORS.navyBg : "transparent" }}>
                          <td className="py-2.5 font-medium">{name}{id === protocol.id ? " (you)" : ""}</td>
                          <td className="py-2.5 font-mono tabular-nums">{valid ? fmtUSD(r.data.totalSupplied) : "excluded"}</td>
                          <td className="py-2.5 font-mono tabular-nums">{valid && lendingTrackedTotal > 0 ? ((r.data.totalSupplied / lendingTrackedTotal) * 100).toFixed(1) + "%" : "—"}</td>
                          <td className="py-2.5 font-mono tabular-nums">{valid && r.data.borrowed !== null ? fmtUSD(r.data.borrowed) : "—"}</td>
                          <td className="py-2.5 font-mono tabular-nums">{util !== null ? util.toFixed(1) + "%" : "—"}</td>
                          <td className="py-2.5">{valid ? <StatusPill status="Live" /> : <span className="text-xs" style={{ color: COLORS.red }}>{!r?.ok ? `[${r?.error?.cause}] ${r?.error?.message}` : "excluded — supplied unavailable"}</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {lendingTrackedExcluded.length > 0 && <p className="text-xs mt-2" style={{ color: COLORS.amber }}>{lendingTrackedExcluded.length} protocol(s) excluded from the share calculation — see reasons above.</p>}
            </div>
          )}
          {!isPerpDex && !isLending && <p className="text-sm" style={{ color: COLORS.sub }}>No competitive-position template built yet for {CATEGORY_LABELS[protocol.category]}.</p>}
        </CollapsibleSection>

        {/* 8. RISK MONITOR */}
        <CollapsibleSection id="risk-monitor" title="Risk Monitor">
          <RiskMonitor protocolId={protocol.id} categories={riskCategories} onChange={setRisksState} />
        </CollapsibleSection>

        {/* 9. CAPITAL ALLOCATION */}
        <CollapsibleSection id="capital-allocation" title="Capital Allocation">
          <div className="flex flex-wrap items-end gap-6 mb-3">
            <div><div className="text-xs uppercase tracking-wide mb-1" style={{ color: COLORS.sub }}>Current allocation (%)</div><input value={allocation.current} onChange={(e) => setAllocation({ ...allocation, current: e.target.value })} placeholder="e.g. 18" className="w-28 border rounded px-2 py-1.5 text-sm font-mono" style={{ borderColor: COLORS.line }} /></div>
            <div><div className="text-xs uppercase tracking-wide mb-1" style={{ color: COLORS.sub }}>Token holdings (optional)</div><input value={allocation.holdings} onChange={(e) => setAllocation({ ...allocation, holdings: e.target.value })} placeholder="e.g. 5500" className="w-32 border rounded px-2 py-1.5 text-sm font-mono" style={{ borderColor: COLORS.line }} /></div>
            <div><div className="text-xs uppercase tracking-wide mb-1" style={{ color: COLORS.sub }}>Suggested allocation</div><div className="text-lg font-mono tabular-nums">{targetAlloc !== null ? targetAlloc.toFixed(1) + "%" : "—"}</div></div>
          </div>
          <div className="text-lg font-medium" style={{ color: allocDiff === null ? COLORS.sub : allocDiff > 0.5 ? COLORS.green : allocDiff < -0.5 ? COLORS.red : COLORS.sub }}>
            {allocDiff === null ? "Set your current allocation to see guidance." : Math.abs(allocDiff) < 0.5 ? "Hold current allocation" : allocDiff > 0 ? `Increase by ${allocDiff.toFixed(1)}%` : `Reduce by ${Math.abs(allocDiff).toFixed(1)}%`}
            {tokensToTrade !== null && <span className="text-sm font-mono" style={{ color: COLORS.sub }}> (~{tokensToTrade.toFixed(0)} {protocol.symbol}{tradeValue ? ` \u2248 ${fmtUSD(tradeValue)}` : ""})</span>}
          </div>
        </CollapsibleSection>

        {/* 10. WATCH LIST */}
        <CollapsibleSection id="watch-list" title="Watch List">
          <WatchList protocolId={protocol.id} />
        </CollapsibleSection>

        {/* 11. THESIS CHANGE LOG */}
        <CollapsibleSection id="thesis-log" title="Thesis Change Log">
          <ThesisLog entries={logEntries} setEntries={setLogEntries} suggestion={logSuggestion} />
        </CollapsibleSection>

        {/* RECONCILIATION — audit-required manual cross-check against official sources */}
        <CollapsibleSection id="reconciliation" title="Reconciliation">
          <p className="text-xs mb-3" style={{ color: COLORS.sub }}>
            No free, independent second live source exists for these numbers — this is a fast manual cross-check, not an automatic one. Paste the figure from the official source next to the dashboard's own value.
          </p>
          {isPerpDex ? (
            <>
              <ReconciliationRow label="24h Trading Volume" dashboardValue={volume24h} source={volumeSource} formula={myVolumeOk ? myTrackedEntry.data.formula : "manual entry"} timestamp={data.updatedAt} checkUrl={protocol.officialAnalyticsUrl} manualValue={reconciliation.volume} onManualChange={(v) => setReconciliation({ ...reconciliation, volume: v })} />
              <ReconciliationRow label="Open Interest" dashboardValue={openInterestNow} source={myOiOk ? myTrackedEntry.data.source : "Manual entry"} formula={myOiOk ? myTrackedEntry.data.formula : "manual entry"} timestamp={data.updatedAt} checkUrl={protocol.officialAnalyticsUrl} manualValue={reconciliation.oi} onManualChange={(v) => setReconciliation({ ...reconciliation, oi: v })} />
            </>
          ) : isLending ? (
            <>
              <ReconciliationRow label="Total Supplied Assets" dashboardValue={totalSupplied} source={totalSuppliedOk ? myLendingEntry.data.source : "Manual entry"} formula="DeFiLlama TVL + derived Borrowed (see Key Business Metrics note)" timestamp={data.updatedAt} checkUrl={protocol.officialAnalyticsUrl} manualValue={lendingReconciliation.supplied} onManualChange={(v) => setLendingReconciliation({ ...lendingReconciliation, supplied: v })} />
              <ReconciliationRow label="Outstanding Borrows" dashboardValue={outstandingBorrows} source={outstandingBorrowsOk ? myLendingEntry.data.source : "Manual entry"} formula="DeFiLlama protocol response, borrowed-field extraction" timestamp={data.updatedAt} checkUrl={protocol.officialAnalyticsUrl} manualValue={lendingReconciliation.borrowed} onManualChange={(v) => setLendingReconciliation({ ...lendingReconciliation, borrowed: v })} />
            </>
          ) : (
            <p className="text-sm" style={{ color: COLORS.sub }}>Reconciliation rows are wired for the Perpetual DEX and Lending templates; other categories don't have auto-fetched figures to reconcile yet.</p>
          )}
        </CollapsibleSection>

        {/* 12. DATA SOURCE DIAGNOSTICS */}
        <CollapsibleSection id="diagnostics" title="Data Source Diagnostics" defaultOpen={false}>
          <DiagnosticsPanel protocolId={protocol.coingeckoId} protocolSlug={protocol.defillamaProtocolSlug} />
        </CollapsibleSection>

        <div className="text-center text-xs pb-6" style={{ color: COLORS.sub }}>
          Price/Mcap/FDV via CoinGecko · TVL/fees/revenue via DeFiLlama · Volume/OI via each protocol's own official API (Hyperliquid, dYdX, GMX) — DeFiLlama's derivatives endpoint is Pro-tier and is not used. Data is best-effort and not investment advice.
        </div>
      </div>
    </div>
  );
}
