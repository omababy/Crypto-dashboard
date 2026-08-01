import React from "react";
import { ChevronDown } from "lucide-react";
import { useStoredJSON } from "../lib/useStoredJSON";

const COLORS = { ink: "#12161C", sub: "#6B7280", line: "#E6E8EB" };

export default function CollapsibleSection({ id, title, subtitle, defaultOpen = false, badge, borderColor, children }) {
  const [open, setOpen] = useStoredJSON(`dashboard:section:${id}`, defaultOpen);
  return (
    <section className="bg-white border rounded-lg" style={{ borderColor: borderColor || COLORS.line }}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-5 py-4 text-left gap-3">
        <div>
          <span className="text-sm font-semibold tracking-wide uppercase" style={{ color: COLORS.ink }}>{title}</span>
          {subtitle && <p className="text-xs mt-0.5" style={{ color: COLORS.sub }}>{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {badge}
          <ChevronDown size={16} color={COLORS.sub} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
        </div>
      </button>
      {open && <div className="px-5 pb-5">{children}</div>}
    </section>
  );
}
