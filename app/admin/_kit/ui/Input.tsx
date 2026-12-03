import React from "react";
import { fieldClass } from "@/lib/ui/field-styles";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean | string;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
}

/** Pole tekstowe w standardzie panelu (lib/ui/field-styles). */
export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ error, startIcon, endIcon, className = "", ...props }, ref) => (
    <div className="relative flex items-center w-full">
      {startIcon && <div className="absolute left-3 text-on-surface-variant pointer-events-none flex items-center">{startIcon}</div>}
      <input
        ref={ref}
        aria-invalid={error ? true : undefined}
        className={fieldClass({
          error: Boolean(error),
          padding: `${startIcon ? "pl-9" : "pl-3"} ${endIcon ? "pr-9" : "pr-3"}`,
          className,
        })}
        {...props}
      />
      {endIcon && <div className="absolute right-3 text-on-surface-variant pointer-events-none flex items-center">{endIcon}</div>}
    </div>
  )
);

Input.displayName = "Input";
