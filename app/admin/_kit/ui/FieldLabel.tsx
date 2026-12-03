import React from "react";

export interface FieldLabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
  hint?: string;
  error?: string;
  children?: React.ReactNode;
  label?: React.ReactNode;
}

/**
 * Etykieta pola formularza o stałej typografii semantycznej (12-13px font-semibold),
 * eliminująca konieczność stosowania krzykliwych stylów uppercase i font-black.
 */
export function FieldLabel({
  required,
  hint,
  error,
  children,
  label,
  className = "",
  ...props
}: FieldLabelProps) {
  const content = children ?? label;
  return (
    <div className="flex items-center justify-between mb-1.5">
      <label
        className={`block text-xs font-semibold text-on-surface-variant ${className}`}
        {...props}
      >
        {content}
        {required && <span className="text-danger ml-1 font-bold">*</span>}
      </label>
      {hint && !error && (
        <span className="text-xs text-on-surface-variant/70">{hint}</span>
      )}
      {error && (
        <span className="text-xs text-danger font-medium">{error}</span>
      )}
    </div>
  );
}
