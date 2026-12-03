export const FIELD_BASE =
    "w-full min-h-11 bg-surface-input border border-surface-container-high rounded-xl text-sm text-on-surface " +
    "placeholder:text-on-surface-variant/50 transition-colors " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:border-primary/40 " +
    "disabled:opacity-50 disabled:cursor-not-allowed";

export const FIELD_ERROR = "border-danger-border focus-visible:ring-danger focus-visible:border-danger-border";

/** Klasy pola z paddingiem i opcjonalnym stanem błędu. */
export function fieldClass(opts: { error?: boolean; className?: string; padding?: string } = {}): string {
    return [FIELD_BASE, opts.padding ?? "px-3", opts.error ? FIELD_ERROR : "", opts.className ?? ""].filter(Boolean).join(" ");
}
