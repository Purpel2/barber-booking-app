import React from "react";

export interface EmptyStateProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

/** Pusty stan list i tabel: stonowany tekst i opcjonalna akcja. */
export function EmptyState({ title, description, action, compact = false, className = "" }: EmptyStateProps) {
  return (
    <div role="status" className={`text-center ${compact ? "py-6 px-4" : "py-12 px-6"} ${className}`}>
      <p className="text-sm font-medium text-on-surface-variant">{title}</p>
      {description && <p className="text-xs text-on-surface-variant/70 mt-1 max-w-sm mx-auto">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
