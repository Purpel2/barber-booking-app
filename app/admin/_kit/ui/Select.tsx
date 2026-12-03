import React from "react";
import { ChevronDown } from "lucide-react";
import { fieldClass } from "@/lib/ui/field-styles";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean | string;
  startIcon?: React.ReactNode;
}

/** Lista rozwijana w standardzie panelu (lib/ui/field-styles). */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ error, startIcon, className = "", children, ...props }, ref) => (
    <div className="relative flex items-center w-full">
      {startIcon && <div className="absolute left-3 text-on-surface-variant pointer-events-none flex items-center">{startIcon}</div>}
      <select
        ref={ref}
        aria-invalid={error ? true : undefined}
        className={fieldClass({
          error: Boolean(error),
          padding: `${startIcon ? "pl-9" : "pl-3"} pr-9`,
          className: `appearance-none cursor-pointer ${className}`,
        })}
        {...props}
      >
        {children}
      </select>
      <div className="absolute right-3 text-on-surface-variant pointer-events-none flex items-center">
        <ChevronDown className="w-4 h-4" aria-hidden />
      </div>
    </div>
  )
);

Select.displayName = "Select";
