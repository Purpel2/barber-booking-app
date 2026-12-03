import { formatBadgeCount, type NavBadgeValue } from "@/lib/admin/nav-badges";

interface NavBadgeProps {
    badge?: NavBadgeValue;
    compact?: boolean;
    onActive?: boolean;
    className?: string;
}

/**
 * Znacznik licznika w nawigacji. Liczby z limitem "9+", tekst (np. minuty) lub kropka.
 * Zawsze ma tekst dla czytników ekranu.
 */
export function NavBadge({ badge, compact = false, onActive = false, className = "" }: NavBadgeProps) {
    if (!badge) return null;

    if (badge.kind === "dot") {
        return (
            <span className={`inline-flex items-center ${className}`} title={badge.title}>
                <span
                    className={`w-2 h-2 rounded-full ring-2 ${onActive ? "bg-on-primary ring-primary" : "bg-primary ring-surface-container-lowest"}`}
                    aria-hidden="true"
                />
                <span className="sr-only">{badge.title}</span>
            </span>
        );
    }

    const label = badge.kind === "count" ? formatBadgeCount(badge.value) : badge.value;
    const tone = onActive
        ? "bg-on-primary text-primary border-on-primary"
        : badge.kind === "text" && badge.tone === "success"
        ? "bg-success-bg text-success-fg border-success-border"
        : badge.kind === "text"
        ? "bg-surface-container-highest text-on-surface border-surface-container-highest"
        : "bg-primary text-on-primary border-primary";

    return (
        <span
            className={`inline-flex items-center justify-center rounded-full border font-bold leading-none tabular-nums text-xs ${
                compact ? "min-w-5 h-5 px-1" : "min-w-6 h-6 px-1.5"
            } ${tone} ${className}`}
        >
            {label}
        </span>
    );
}
