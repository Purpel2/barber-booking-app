import React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

export interface StatCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  trend?: { direction: "up" | "down" | "flat"; label: React.ReactNode; positiveIsDown?: boolean };
  emphasis?: boolean;
  className?: string;
}

/** Kafelek KPI: wartość font-headline z cyframi o stałej szerokości. */
export function StatCard({ label, value, hint, trend, emphasis = false, className = "" }: StatCardProps) {
  const good = trend && trend.direction !== "flat" && (trend.direction === "up") !== Boolean(trend.positiveIsDown);
  const TrendIcon = trend?.direction === "up" ? ArrowUpRight : trend?.direction === "down" ? ArrowDownRight : Minus;
  return (
    <div className={`rounded-2xl border bg-surface-container p-4 sm:p-5 min-w-0 ${emphasis ? "border-primary/30" : "border-surface-container-high"} ${className}`}>
      <p className="text-xs font-medium text-on-surface-variant truncate">{label}</p>
      <p className="mt-1 font-headline font-black tracking-tight text-2xl tabular-nums text-on-surface truncate">{value}</p>
      {(hint || trend) && (
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-on-surface-variant">
          {trend && (
            <span className={`inline-flex items-center gap-0.5 font-semibold ${trend.direction === "flat" ? "" : good ? "text-success-fg" : "text-danger-fg"}`}>
              <TrendIcon className="w-3.5 h-3.5" aria-hidden />
              {trend.label}
            </span>
          )}
          {hint && <span className="truncate">{hint}</span>}
        </div>
      )}
    </div>
  );
}
