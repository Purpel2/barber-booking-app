export type PaletteScope = "nav" | "all";

export type CalendarQuickAction = "walkin" | "new" | "block";
export const CALENDAR_QUICK_ACTIONS: CalendarQuickAction[] = ["walkin", "new", "block"];
export const CALENDAR_QUICK_ACTION_EVENT = "calendar-quick-action";

/** Szybka akcja kalendarza z parametru albo null dla nieznanej wartości. */
export function parseCalendarQuickAction(raw: unknown): CalendarQuickAction | null {
    return typeof raw === "string" && (CALENDAR_QUICK_ACTIONS as string[]).includes(raw) ? (raw as CalendarQuickAction) : null;
}

export interface PaletteFilterable {
    kind: "nav" | "action";
    title: string;
    subtitle?: string;
    keywords?: string[];
}

function normalize(s: string): string {
    return s.toLocaleLowerCase("pl").normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/ł/g, "l");
}

/** Filtr po zakresie i zapytaniu (bez polskich znaków: „grafik” = „gráfik”, „zmiana” = „zmianą”). */
export function filterPaletteCommands<T extends PaletteFilterable>(commands: T[], query: string, scope: PaletteScope): T[] {
    const q = normalize(query.trim());
    return commands.filter((cmd) => {
        if (scope === "nav" && cmd.kind !== "nav") return false;
        if (!q) return true;
        return [cmd.title, cmd.subtitle ?? "", ...(cmd.keywords ?? [])].some((t) => normalize(t).includes(q));
    });
}
