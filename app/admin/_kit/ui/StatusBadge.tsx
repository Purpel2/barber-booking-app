import React from "react";

export type StatusTone = "neutral" | "muted" | "primary" | "success" | "warning" | "danger";

export interface StatusBadgeProps {
  tone?: StatusTone;
  children: React.ReactNode;
  pulse?: boolean;
  hideDot?: boolean;
  title?: string;
  className?: string;
  /** Pozwala zawijać długi tekst w wąskim kontenerze. */
  wrap?: boolean;
}

const BASE = "inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider leading-5";

const TONE: Record<StatusTone, { pill: string; dot: string }> = {
  neutral: { pill: "bg-on-surface-variant/16 text-on-surface-variant", dot: "bg-on-surface-variant" },
  muted: { pill: "bg-on-surface-variant/8 text-on-surface-variant/80", dot: "bg-on-surface-variant/70" },
  primary: { pill: "bg-primary/16 text-primary", dot: "bg-primary" },
  success: { pill: "bg-success-fg/16 text-success-fg", dot: "bg-success-fg" },
  warning: { pill: "bg-warning-fg/16 text-warning-fg", dot: "bg-warning-fg" },
  danger: { pill: "bg-danger-fg/16 text-danger-fg", dot: "bg-danger-fg" },
};

/** Etykieta statusu w kolorze tonu; opcjonalna pulsująca kropka dla stanu „na żywo”. */
export function StatusBadge({ tone = "neutral", children, pulse = false, hideDot = false, title, className = "", wrap = false }: StatusBadgeProps) {
  const t = TONE[tone];
  return (
    <span className={`${BASE} ${wrap ? "whitespace-normal break-words max-w-full" : "whitespace-nowrap"} ${t.pill} ${className}`} title={title}>
      {pulse && !hideDot && (
        <span aria-hidden className="relative flex w-1.5 h-1.5 shrink-0">
          <span className={`absolute inset-0 rounded-full ${t.dot} opacity-60 animate-ping`} />
          <span className={`relative w-1.5 h-1.5 rounded-full ${t.dot}`} />
        </span>
      )}
      {children}
    </span>
  );
}
