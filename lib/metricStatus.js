export const METRIC_STATUS = {
  LIVE: "Live",
  CACHED: "Cached",
  MANUAL: "Manual",
  STALE: "Stale",
  FAILED: "Failed",
  NOT_APPLICABLE: "Not Applicable",
};

export const METRIC_STATUS_STYLE = {
  [METRIC_STATUS.LIVE]:           { fg: "#12305C", bg: "#EEF2F8" },
  [METRIC_STATUS.CACHED]:         { fg: "#12305C", bg: "#EEF2F8" },
  [METRIC_STATUS.MANUAL]:         { fg: "#9A6700", bg: "#FFF6DF" },
  [METRIC_STATUS.STALE]:          { fg: "#9A6700", bg: "#FFF6DF" },
  [METRIC_STATUS.FAILED]:         { fg: "#B3261E", bg: "#FCEAE9" },
  [METRIC_STATUS.NOT_APPLICABLE]: { fg: "#6B7280", bg: "#F1F2F4" },
};

const FRESHNESS_MS = {
  hourly: 3 * 60 * 60 * 1000,
  daily: 36 * 60 * 60 * 1000, // 1.5x the expected 24h cycle before calling it stale
  weekly: 9 * 24 * 60 * 60 * 1000,
};

/**
 * @param {Object} ctx
 * @param {boolean} ctx.applicable        does this metric even apply to this protocol's category?
 * @param {boolean} ctx.automatic         does a live pipeline exist for this metric at all?
 * @param {boolean} ctx.fetchAttempted    did we try a live fetch this session?
 * @param {boolean} ctx.fetchOk           did that fetch succeed?
 * @param {boolean} ctx.cached            did the proxy serve this from its own cache?
 * @param {number|null} ctx.lastGoodAt    epoch ms of the last known-good value, if any
 * @param {string} ctx.updateFrequency    "hourly" | "daily" | "weekly"
 */
export function computeMetricStatus(ctx) {
  const { applicable, automatic, fetchAttempted, fetchOk, cached, lastGoodAt, updateFrequency } = ctx;

  if (!applicable) return METRIC_STATUS.NOT_APPLICABLE;
  if (!automatic) return METRIC_STATUS.MANUAL;

  if (fetchAttempted && fetchOk) return cached ? METRIC_STATUS.CACHED : METRIC_STATUS.LIVE;

  // Fetch failed (or wasn't attempted yet) — fall back to last known good
  // value, if we have one and it isn't too old to trust.
  if (lastGoodAt) {
    const maxAge = FRESHNESS_MS[updateFrequency] || FRESHNESS_MS.daily;
    if (Date.now() - lastGoodAt <= maxAge) return METRIC_STATUS.STALE;
  }
  return METRIC_STATUS.FAILED;
}
