import React from "react";
import { METRIC_STATUS_STYLE } from "../lib/metricStatus";
import { MOMENTUM_STYLE } from "../lib/momentum";

export function StatusPill({ status }) {
  const s = METRIC_STATUS_STYLE[status] || METRIC_STATUS_STYLE["Not Applicable"];
  return (
    <span className="text-[10px] font-medium tracking-wide uppercase px-1.5 py-0.5 rounded" style={{ background: s.bg, color: s.fg }}>
      {status}
    </span>
  );
}

export function MomentumBadge({ momentum }) {
  const s = MOMENTUM_STYLE[momentum] || MOMENTUM_STYLE["Insufficient data"];
  return (
    <span className="text-xs font-medium px-2 py-0.5 rounded" style={{ background: s.bg, color: s.fg }}>
      {momentum}
    </span>
  );
}
