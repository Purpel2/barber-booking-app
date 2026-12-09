import { clipBreaksToShift, parseShiftBreaks, type ShiftBreak } from "@/lib/staff/shift-breaks";
import { clampToOpening, openingForDay, type OpeningHour } from "@/lib/settings/opening-hours-shared";

export type PlanCell =
    | { kind: "DEFAULT" }
    | { kind: "OFF" }
    | { kind: "SHIFT"; startMinute: number; endMinute: number; breaks: ShiftBreak[]; templateId: string | null };

export interface WeeklyDay {
    isWorking: boolean;
    startMinute: number;
    endMinute: number;
    breaks: ShiftBreak[];
}

export interface MonthDay {
    date: string;
    day: number;
    dayOfWeek: number;
    isWeekend: boolean;
}

/** Klucz komórki grafiku: barber i dzień. */
export const cellKey = (barberId: string, date: string) => `${barberId}|${date}`;
/** Rozbija klucz komórki grafiku na barbera i dzień. */
export const splitKey = (key: string) => {
    const i = key.indexOf("|");
    return { barberId: key.slice(0, i), date: key.slice(i + 1) };
};

const pad = (n: number) => String(n).padStart(2, "0");
/** Czy wartość jest miesiącem w formacie YYYY-MM. */
export const isMonthKey = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** Dzień tygodnia ISO (1 = pon … 7 = nd). */
export function isoDow(date: string): number {
    const js = new Date(`${date}T12:00:00Z`).getUTCDay();
    return js === 0 ? 7 : js;
}

/** Dzień przesunięty o podaną liczbę dni (YYYY-MM-DD). */
export function addDays(date: string, n: number): string {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

/** Dni miesiąca z dniem tygodnia i oznaczeniem weekendu. */
export function monthDays(month: string): MonthDay[] {
    const [y, m] = month.split("-").map(Number);
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: count }, (_, i) => {
        const date = `${y}-${pad(m)}-${pad(i + 1)}`;
        const dayOfWeek = isoDow(date);
        return { date, day: i + 1, dayOfWeek, isWeekend: dayOfWeek >= 6 };
    });
}

/** Miesiąc przesunięty o podaną liczbę miesięcy (YYYY-MM). */
export function shiftMonth(month: string, delta: number): string {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** Grafik stały dnia tygodnia; brak wiersza = domyślne reguły silnika (pn–pt 8–18, sob 9–16, nd wolne). */
export function weeklyFallback(dayOfWeek: number): WeeklyDay {
    if (dayOfWeek <= 5) return { isWorking: true, startMinute: 480, endMinute: 1080, breaks: [] };
    if (dayOfWeek === 6) return { isWorking: true, startMinute: 540, endMinute: 960, breaks: [] };
    return { isWorking: false, startMinute: 0, endMinute: 0, breaks: [] };
}

/** Wiersz wyjątku z bazy → komórka planu (breaks = null → przerwy grafiku stałego przycięte do godzin). */
export function cellFromOverride(o: { isWorking: boolean; startMinute: number; endMinute: number; breaks?: unknown; templateId?: string | null } | null, weekly: WeeklyDay): PlanCell {
    if (!o) return { kind: "DEFAULT" };
    if (!o.isWorking) return { kind: "OFF" };
    const own = parseShiftBreaks(o.breaks);
    return { kind: "SHIFT", startMinute: o.startMinute, endMinute: o.endMinute, breaks: own ?? clipBreaksToShift(weekly.breaks, o.startMinute, o.endMinute), templateId: o.templateId ?? null };
}

const breaksEqual = (a: ShiftBreak[], b: ShiftBreak[]) =>
    a.length === b.length && a.every((x, i) => x.startMinute === b[i].startMinute && x.endMinute === b[i].endMinute);

/** Komórka równoważna grafikowi stałemu → DEFAULT (brak wyjątku). */
export function normalizeCell(cell: PlanCell, weekly: WeeklyDay): PlanCell {
    if (cell.kind === "OFF" && !weekly.isWorking) return { kind: "DEFAULT" };
    if (
        cell.kind === "SHIFT" &&
        weekly.isWorking &&
        cell.startMinute === weekly.startMinute &&
        cell.endMinute === weekly.endMinute &&
        breaksEqual(cell.breaks, clipBreaksToShift(weekly.breaks, weekly.startMinute, weekly.endMinute))
    ) {
        return { kind: "DEFAULT" };
    }
    return cell;
}

/** Czy dwie komórki grafiku są takie same. */
export function cellsEqual(a: PlanCell, b: PlanCell): boolean {
    if (a.kind !== b.kind) return false;
    if (a.kind === "SHIFT" && b.kind === "SHIFT") return a.startMinute === b.startMinute && a.endMinute === b.endMinute && breaksEqual(a.breaks, b.breaks);
    return true;
}

export interface EffectiveDay {
    isWorking: boolean;
    startMinute: number;
    endMinute: number;
    breaks: ShiftBreak[];
    clamped: boolean;
    salonClosed: boolean;
}

/** Dzień po zastosowaniu komórki i godzin otwarcia salonu (ta sama kolejność co resolveDailySchedule). */
export function effectiveDay(cell: PlanCell, weekly: WeeklyDay, opening: OpeningHour[], dayOfWeek: number): EffectiveDay {
    const raw =
        cell.kind === "OFF"
            ? null
            : cell.kind === "SHIFT"
              ? { startMinute: cell.startMinute, endMinute: cell.endMinute, breaks: cell.breaks }
              : weekly.isWorking
                ? { startMinute: weekly.startMinute, endMinute: weekly.endMinute, breaks: weekly.breaks }
                : null;
    const open = openingForDay(opening, dayOfWeek);
    if (!raw) return { isWorking: false, startMinute: 0, endMinute: 0, breaks: [], clamped: false, salonClosed: !open.isOpen };
    if (cell.kind === "SHIFT" && !open.isOpen) {
        return { isWorking: true, startMinute: raw.startMinute, endMinute: raw.endMinute, breaks: clipBreaksToShift(raw.breaks, raw.startMinute, raw.endMinute), clamped: false, salonClosed: true };
    }
    const c = clampToOpening(raw, open);
    if (!c) return { isWorking: false, startMinute: 0, endMinute: 0, breaks: [], clamped: open.isOpen, salonClosed: !open.isOpen };
    return {
        isWorking: true,
        startMinute: c.startMinute,
        endMinute: c.endMinute,
        breaks: clipBreaksToShift(raw.breaks, c.startMinute, c.endMinute),
        clamped: c.startMinute !== raw.startMinute || c.endMinute !== raw.endMinute,
        salonClosed: false,
    };
}

export interface OverrideWrite {
    barberId: string;
    date: string;
    isWorking: boolean;
    startMinute: number;
    endMinute: number;
    breaks: ShiftBreak[];
    templateId: string | null;
}

/**
 * Różnica planu względem bazy. Zapisujemy tylko komórki, które się zmieniły; komórka równa grafikowi stałemu
 * usuwa wyjątek zamiast go zapisywać.
 */
export function diffMonthPlan(input: {
    current: Record<string, PlanCell>;
    plan: Record<string, PlanCell>;
    weeklyFor: (key: string) => WeeklyDay;
}): { writes: OverrideWrite[]; deletes: { barberId: string; date: string }[]; changedKeys: string[] } {
    const writes: OverrideWrite[] = [];
    const deletes: { barberId: string; date: string }[] = [];
    const changedKeys: string[] = [];
    for (const [key, planned] of Object.entries(input.plan)) {
        const weekly = input.weeklyFor(key);
        const next = normalizeCell(planned, weekly);
        const prev = normalizeCell(input.current[key] ?? { kind: "DEFAULT" }, weekly);
        if (cellsEqual(next, prev)) continue;
        changedKeys.push(key);
        const { barberId, date } = splitKey(key);
        if (next.kind === "DEFAULT") deletes.push({ barberId, date });
        else if (next.kind === "OFF") writes.push({ barberId, date, isWorking: false, startMinute: 0, endMinute: 0, breaks: [], templateId: null });
        else writes.push({ barberId, date, isWorking: true, startMinute: next.startMinute, endMinute: next.endMinute, breaks: next.breaks, templateId: next.templateId });
    }
    return { writes, deletes, changedKeys };
}

export interface PlanReservation {
    id: string;
    barberId: string;
    date: string;
    startMinute: number;
    endMinute: number;
    clientName: string;
}

export type PlanCollisionReason = "OFF" | "OUTSIDE_HOURS" | "BREAK";

export interface PlanCollision extends PlanReservation {
    reason: PlanCollisionReason;
}

export const PLAN_COLLISION_LABEL: Record<PlanCollisionReason, string> = {
    OFF: "barber nie pracuje w tym dniu",
    OUTSIDE_HOURS: "poza nowymi godzinami zmiany",
    BREAK: "w czasie przerwy",
};

/** Powód kolizji wizyty z dniem pracy (wolne, poza godzinami, przerwa) albo null. */
export function collisionReason(day: EffectiveDay, r: Pick<PlanReservation, "startMinute" | "endMinute">): PlanCollisionReason | null {
    if (!day.isWorking) return "OFF";
    if (r.startMinute < day.startMinute || r.endMinute > day.endMinute) return "OUTSIDE_HOURS";
    if (day.breaks.some((b) => r.startMinute < b.endMinute && r.endMinute > b.startMinute)) return "BREAK";
    return null;
}

/** „Zostaw wizytę”: zmiana obejmuje wizytę w całości (przerwy nachodzące na wizytę są usuwane). */
export function extendToFit(day: EffectiveDay, keep: Pick<PlanReservation, "startMinute" | "endMinute">[], templateId: string | null = null): PlanCell {
    const start = Math.min(...keep.map((r) => r.startMinute), ...(day.isWorking ? [day.startMinute] : []));
    const end = Math.max(...keep.map((r) => r.endMinute), ...(day.isWorking ? [day.endMinute] : []));
    const breaks = day.isWorking ? day.breaks.filter((b) => !keep.some((r) => r.startMinute < b.endMinute && r.endMinute > b.startMinute)) : [];
    return { kind: "SHIFT", startMinute: start, endMinute: end, breaks, templateId };
}

/**
 * Kopiuje wzór tygodni: każda data bierze wartość z dnia o `weeks * 7` dni wcześniej (ten sam dzień tygodnia).
 * Źródło sprzed miesiąca czytane z `previous`, źródło w miesiącu z już wyliczonego wyniku, więc wzór się powtarza.
 * „Skopiuj z poprzedniego miesiąca”: weeks 4 od 1. dnia; „Powtórz tydz. 1–2”: weeks 2 od 15. dnia.
 */
export function repeatByWeeks(input: {
    month: string;
    barberIds: string[];
    weeks: number;
    fromDate: string;
    plan: Record<string, PlanCell>;
    previous: Record<string, PlanCell>;
}): Record<string, PlanCell> {
    const out: Record<string, PlanCell> = { ...input.plan };
    const offset = input.weeks * 7;
    for (const d of monthDays(input.month)) {
        if (d.date < input.fromDate) continue;
        const src = addDays(d.date, -offset);
        for (const b of input.barberIds) {
            const k = cellKey(b, src);
            const value = src.startsWith(input.month) ? out[k] : input.previous[k];
            out[cellKey(b, d.date)] = value ?? { kind: "DEFAULT" };
        }
    }
    return out;
}

/** Suma kontrolna wyjątków miesiąca (wykrywanie zmian zrobionych w międzyczasie – modal wyjątków, inna osoba). */
export function monthChecksum(rows: { barberId: string; date: string; isWorking: boolean; startMinute: number; endMinute: number; breaks?: unknown }[]): string {
    const text = rows
        .map((r) => `${r.barberId}|${r.date}|${r.isWorking ? 1 : 0}|${r.startMinute}|${r.endMinute}|${JSON.stringify(parseShiftBreaks(r.breaks))}`)
        .sort()
        .join(";");
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return `${rows.length}:${(h >>> 0).toString(16)}`;
}

/** Minuty od północy w formacie HH:mm. */
export const hhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
/** Godzina HH:mm w minutach od północy albo null dla nieprawidłowej wartości. */
export function parseHHMM(v: string): number | null {
    const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    return h <= 24 && min < 60 && h * 60 + min <= 1440 ? h * 60 + min : null;
}
