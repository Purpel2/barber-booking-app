"use client";

import React from "react";

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  id?: string;
  name?: string;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}

/**
 * Przełącznik włącz/wyłącz z role="switch" i aria-checked; obszar kliknięcia co najmniej 44 px.
 * Do stanów binarnych (włączone / wyłączone).
 */
export function Switch({ checked, onCheckedChange, label, description, disabled = false, id, name, className = "", ...aria }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      name={name}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={`group inline-flex items-center gap-3 min-h-11 text-left rounded-xl cursor-pointer select-none focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...aria}
    >
      <span
        aria-hidden
        className={`relative inline-flex w-10 h-6 shrink-0 rounded-full border transition-colors group-focus-visible:ring-2 group-focus-visible:ring-primary/40 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-surface-container ${
          checked ? "bg-primary border-primary" : "bg-surface-input border-outline-variant/60 group-hover:border-outline-variant"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full shadow-sm transition-transform ${
            checked ? "translate-x-4.5 bg-on-primary" : "translate-x-0 bg-on-surface-variant"
          }`}
        />
      </span>
      {(label || description) && (
        <span className="min-w-0 flex flex-col gap-0.5">
          {label && <span className="text-sm leading-5 text-on-surface">{label}</span>}
          {description && <span className="text-xs text-on-surface-variant">{description}</span>}
        </span>
      )}
    </button>
  );
}
