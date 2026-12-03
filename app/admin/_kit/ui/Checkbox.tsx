"use client";

import React, { useEffect, useRef } from "react";
import { Check, Minus } from "lucide-react";

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  indeterminate?: boolean;
  bare?: boolean;
  className?: string;
  ref?: React.Ref<HTMLInputElement>;
}

const BOX =
  "peer appearance-none w-5 h-5 shrink-0 rounded-md border border-outline-variant/60 bg-surface-input transition-colors cursor-pointer " +
  "hover:border-outline-variant checked:bg-primary checked:border-primary indeterminate:bg-primary indeterminate:border-primary " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger-border";

/**
 * Pole wyboru panelu: natywny <input> (formularze, klawiatura, czytniki ekranu) ze stylem salonu
 * (`appearance-none` + ikona Check/Minus). Obszar kliknięcia co najmniej 44 px.
 */
export function Checkbox({ label, description, indeterminate = false, bare = false, className = "", ref, disabled, ...props }: CheckboxProps) {
  const innerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (innerRef.current) innerRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const setRef = (el: HTMLInputElement | null) => {
    innerRef.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) (ref as React.RefObject<HTMLInputElement | null>).current = el;
  };

  const box = (
    <span className={`relative inline-flex items-center justify-center w-5 h-5 shrink-0 ${bare ? className : ""}`}>
      <input ref={setRef} type="checkbox" disabled={disabled} className={BOX} {...props} />
      <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute w-3.5 h-3.5 text-on-primary opacity-0 peer-checked:opacity-100 peer-indeterminate:opacity-0 transition-opacity" />
      <Minus aria-hidden strokeWidth={3} className="pointer-events-none absolute w-3.5 h-3.5 text-on-primary opacity-0 peer-indeterminate:opacity-100 transition-opacity" />
    </span>
  );

  if (bare) return box;

  if (!label) {
    return (
      <label className={`inline-flex items-center justify-center min-w-11 min-h-11 ${disabled ? "cursor-not-allowed" : "cursor-pointer"} ${className}`}>
        {box}
      </label>
    );
  }

  return (
    <label className={`flex items-start gap-3 min-h-11 py-3 ${disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"} ${className}`}>
      {box}
      <span className="min-w-0 flex flex-col gap-0.5">
        <span className="text-sm leading-5 text-on-surface">{label}</span>
        {description && <span className="text-xs text-on-surface-variant">{description}</span>}
      </span>
    </label>
  );
}
