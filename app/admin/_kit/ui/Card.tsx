import React from "react";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "interactive" | "inset" | "accent" | "danger";
  padding?: "none" | "sm" | "md" | "lg" | "xl";
  children: React.ReactNode;
}

const variantStyles = {
  default: "bg-surface-container border border-surface-container-high shadow-xl",
  interactive:
    "bg-surface-container border border-surface-container-high hover:border-primary/60 hover:shadow-2xl hover:-translate-y-0.5 transition-[color,background-color,border-color,box-shadow,transform,scale,translate] cursor-pointer shadow-xl",
  inset: "bg-surface-input border border-surface-container-high shadow-inner",
  accent: "bg-primary/5 border border-primary/30 shadow-xl",
  danger: "bg-danger-bg border border-danger-border shadow-xl",
};

const paddingStyles = {
  none: "p-0",
  sm: "p-3",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
  xl: "p-6 sm:p-8",
};

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ variant = "default", padding = "md", className = "", children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={`rounded-2xl text-on-surface ${variantStyles[variant]} ${paddingStyles[padding]} ${className}`}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";
