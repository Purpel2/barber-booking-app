import { Loader2 } from "lucide-react";

export interface SpinnerProps {
    size?: "xs" | "sm" | "md" | "lg" | "xl";
    variant?: "primary" | "on-surface" | "muted" | "current";
    className?: string;
    label?: string;
}

const sizeClasses = {
    xs: "w-3 h-3",
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-8 h-8",
    xl: "w-12 h-12",
};

const variantClasses = {
    primary: "text-primary",
    "on-surface": "text-on-surface",
    muted: "text-on-surface-variant",
    current: "text-current",
};

/**
 * Ujednolicony komponent wskaźnika ładowania ze wsparciem dostępności (role="status").
 */
export function Spinner({
    size = "md",
    variant = "primary",
    className = "",
    label = "Ładowanie...",
}: SpinnerProps) {
    return (
        <span role="status" className="inline-flex items-center justify-center">
            <Loader2
                className={`animate-spin ${sizeClasses[size]} ${variantClasses[variant]} ${className}`}
                aria-hidden="true"
            />
            <span className="sr-only">{label}</span>
        </span>
    );
}
