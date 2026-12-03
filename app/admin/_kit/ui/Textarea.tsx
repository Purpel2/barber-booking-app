import React from "react";
import { fieldClass } from "@/lib/ui/field-styles";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean | string;
}

/** Pole wieloliniowe w standardzie panelu (lib/ui/field-styles). */
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ error, className = "", ...props }, ref) => (
  <textarea
    ref={ref}
    aria-invalid={error ? true : undefined}
    className={fieldClass({ error: Boolean(error), padding: "px-3 py-2.5", className: `resize-y min-h-20 ${className}` })}
    {...props}
  />
));

Textarea.displayName = "Textarea";
