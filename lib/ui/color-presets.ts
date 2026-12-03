export const COLOR_PRESETS = [
    { hex: "#e05252", name: "Karmazyn" },
    { hex: "#d97706", name: "Bursztyn" },
    { hex: "#f97316", name: "Pomarańcz" },
    { hex: "#10b981", name: "Szmaragd" },
    { hex: "#06b6d4", name: "Cyjan" },
    { hex: "#3b82f6", name: "Błękit" },
    { hex: "#8b5cf6", name: "Fiolet" },
    { hex: "#ec4899", name: "Róż" },
    { hex: "#64748b", name: "Grafit" },
    { hex: "#84cc16", name: "Limonka" },
    { hex: "#6366f1", name: "Indygo" },
    { hex: "#d946ef", name: "Fuksja" },
] as const;

export const DEFAULT_ROLE_COLOR = "#e05252";

/** Czy kolor należy do palety. */
export function isPresetColor(color: string | null | undefined): boolean {
    const c = color?.trim().toLowerCase();
    return !!c && COLOR_PRESETS.some((p) => p.hex === c);
}

/** Wartość spoza palety (stare dane, ręczny request) wraca do domyślnej. */
export function normalizePresetColor(color: string | null | undefined): string {
    return isPresetColor(color) ? color!.trim().toLowerCase() : DEFAULT_ROLE_COLOR;
}

