import React from "react";
import { Loader2 } from "lucide-react";

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  "aria-label": string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon: React.ReactNode;
  isLoading?: boolean;
}

/**
 * Dostępny komponent przycisku ikonowego (WCAG 2.1 AA).
 * Wymusza podanie opisowego aria-label, zapewnia stany :focus-visible oraz minimalny touch target.
 */
export function IconButton({
  "aria-label": ariaLabel,
  variant = "ghost",
  size = "md",
  icon,
  isLoading = false,
  className = "",
  disabled,
  ...props
}: IconButtonProps) {
  const sizeClasses = {
    sm: "w-11 h-11 min-w-11 min-h-11 text-xs p-1.5 rounded-xl",
    md: "w-11 h-11 min-w-11 min-h-11 text-sm p-2 rounded-xl",
    lg: "w-12 h-12 min-w-[48px] min-h-[48px] text-base p-2.5 rounded-2xl",
  }[size];

  const variantClasses = {
    primary: "bg-primary hover:bg-primary-hover text-on-primary shadow-sm",
    secondary: "bg-surface-container-high hover:bg-surface-container-highest text-on-surface border border-surface-container-highest",
    ghost: "bg-transparent hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface",
    danger: "bg-danger/10 hover:bg-danger/20 text-danger-fg border border-danger/25",
  }[variant];

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={props.title || ariaLabel}
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center transition-all cursor-pointer select-none active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container ${sizeClasses} ${variantClasses} ${className}`}
      {...props}
    >
      {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : icon}
    </button>
  );
}
