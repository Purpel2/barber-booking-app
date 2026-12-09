export const WALKIN_SLOT = 15;
export const WALKIN_GRACE = 5;

export interface FreeWindow {
    startMinute: number;
    gapMinutes: number;
    isNow: boolean;
}

/**
 * Wszystkie ciągłe wolne okna od teraz (z małym zapasem na spóźnienie) z listy slotów, w kolejności dnia.
 * @param slots - Sloty co 15 min z informacją, czy są wolne.
 * @param nowMinute - Bieżąca minuta dnia.
 */
export function findFreeWindows(slots: { minute: number; canFit: boolean }[], nowMinute: number): FreeWindow[] {
    const earliest = Math.floor(Math.max(0, nowMinute - WALKIN_GRACE) / WALKIN_SLOT) * WALKIN_SLOT;
    const sorted = [...slots].filter((s) => s.minute >= earliest).sort((a, b) => a.minute - b.minute);
    const windows: FreeWindow[] = [];
    let i = 0;
    while (i < sorted.length) {
        if (!sorted[i].canFit) {
            i++;
            continue;
        }
        const startMinute = sorted[i].minute;
        let end = startMinute + WALKIN_SLOT;
        i++;
        while (i < sorted.length && sorted[i].canFit && sorted[i].minute === end) {
            end += WALKIN_SLOT;
            i++;
        }
        const isNow = startMinute <= nowMinute + WALKIN_GRACE;
        const effectiveStart = isNow ? Math.max(startMinute, nowMinute) : startMinute;
        windows.push({ startMinute: effectiveStart, gapMinutes: Math.max(0, end - effectiveStart), isNow });
    }
    return windows;
}

/** Pierwsze ciągłe wolne okno od teraz (z małym zapasem na spóźnienie) z listy slotów. */
export function findFreeWindow(slots: { minute: number; canFit: boolean }[], nowMinute: number): FreeWindow | null {
    return findFreeWindows(slots, nowMinute)[0] ?? null;
}

/** „Ktokolwiek”: wolny teraz z najdłuższym oknem, inaczej najwcześniejsze okno. */
export function pickAnyBarber<T extends { window: FreeWindow | null }>(rows: T[]): T | null {
    const withWindow = rows.filter((r) => r.window && r.window.gapMinutes >= WALKIN_SLOT);
    const now = withWindow.filter((r) => r.window!.isNow).sort((a, b) => b.window!.gapMinutes - a.window!.gapMinutes);
    if (now.length > 0) return now[0];
    return withWindow.sort((a, b) => a.window!.startMinute - b.window!.startMinute)[0] ?? null;
}

/** Start wizyty walk-in: „teraz” zaokrąglone w dół do 5 min, ale nie przed początkiem okna. */
export function walkInStartMinute(window: FreeWindow, nowMinute: number): number {
    if (!window.isNow) return window.startMinute;
    return Math.max(window.startMinute - (window.startMinute % 5), nowMinute - (nowMinute % 5));
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Stan barbera na liście „Wolni teraz” wraz z powodem, gdy kafel jest nieaktywny. */
export function walkInBarberStatus(b: {
    window: FreeWindow | null;
    freeUntil?: string | null;
    reason: string | null;
    servicesCount: number;
    overtimeOnly?: boolean;
    shiftEnd?: string | null;
}): { label: string; tone: "success" | "warning" | "muted" | "danger"; disabled: boolean } {
    const w = b.window;
    if (!w) return { label: b.reason ?? "Brak wolnego okna dziś", tone: "muted", disabled: true };
    if (b.overtimeOnly) {
        if (b.servicesCount === 0) return { label: "Brak miejsca nawet w nadgodzinach", tone: "muted", disabled: true };
        const when = w.isNow ? "teraz" : `od ${hhmm(w.startMinute)}`;
        return {
            label: w.gapMinutes > 0 ? `Nadgodziny ${when} · zmiana do ${b.shiftEnd ?? hhmm(w.startMinute + w.gapMinutes)}` : `Po zmianie · nadgodziny ${when}`,
            tone: "danger",
            disabled: false,
        };
    }
    if (b.servicesCount === 0) {
        return { label: `${w.isNow ? "Wolny" : `Od ${hhmm(w.startMinute)}`} tylko ${w.gapMinutes} min – za krótko na usługę`, tone: "muted", disabled: true };
    }
    return w.isNow
        ? { label: `Wolny teraz${b.freeUntil ? ` · do ${b.freeUntil}` : ""}`, tone: "success", disabled: false }
        : { label: `Wolny od ${hhmm(w.startMinute)}`, tone: "warning", disabled: false };
}

export type HardEndReason = "NEXT_VISIT" | "BLOCK" | "CLOSING";

export interface OvertimeLimits {
    workEndMinute: number;
    hardEndMinute: number;
    hardEndReason: HardEndReason;
}

export type WalkInFit =
    | { status: "FITS"; endMinute: number }
    | { status: "OVERTIME"; endMinute: number; overtimeMinutes: number }
    | { status: "BLOCKED"; endMinute: number; reason: string };

/** Twarda granica = najwcześniejsza z: kolejna wizyta, blokada / nieobecność, zamknięcie salonu. */
export function pickHardEnd(input: {
    workEndMinute: number;
    closingMinute: number;
    nextVisitMinute: number | null;
    nextBlockMinute: number | null;
}): OvertimeLimits {
    const candidates: { m: number; r: HardEndReason }[] = [{ m: input.closingMinute, r: "CLOSING" }];
    if (input.nextVisitMinute !== null) candidates.push({ m: input.nextVisitMinute, r: "NEXT_VISIT" });
    if (input.nextBlockMinute !== null) candidates.push({ m: input.nextBlockMinute, r: "BLOCK" });
    const order: HardEndReason[] = ["NEXT_VISIT", "BLOCK", "CLOSING"];
    candidates.sort((a, b) => a.m - b.m || order.indexOf(a.r) - order.indexOf(b.r));
    const hard = candidates[0];
    return { workEndMinute: input.workEndMinute, hardEndMinute: Math.max(input.workEndMinute, hard.m), hardEndReason: hard.r };
}

/** Czy wizyta walk-in zmieści się w wolnym oknie; jeśli nie, ile nadgodzin wymaga i czy mieści się w limicie. */
export function walkInFit(input: {
    startMinute: number;
    blockMinutes: number;
    window: FreeWindow;
    limits: OvertimeLimits | null;
}): WalkInFit {
    const endMinute = input.startMinute + input.blockMinutes;
    const windowEnd = input.window.startMinute + input.window.gapMinutes;
    if (endMinute <= windowEnd) return { status: "FITS", endMinute };
    const limits = input.limits;
    if (!limits || windowEnd < limits.workEndMinute) {
        return { status: "BLOCKED", endMinute, reason: `Nie zmieści się przed ${hhmm(windowEnd)} (kolejna wizyta lub przerwa)` };
    }
    if (endMinute > limits.hardEndMinute) {
        const at = hhmm(limits.hardEndMinute);
        const reason =
            limits.hardEndReason === "NEXT_VISIT"
                ? `Koliduje z wizytą o ${at}`
                : limits.hardEndReason === "BLOCK"
                  ? `Koliduje z blokadą od ${at}`
                  : `Kończyłaby się po zamknięciu salonu (${at})`;
        return { status: "BLOCKED", endMinute, reason };
    }
    return { status: "OVERTIME", endMinute, overtimeMinutes: Math.max(0, endMinute - limits.workEndMinute) };
}

/** Koniec przedłużonej zmiany: do końca wizyty, w górę do pełnych 5 min, nie dalej niż twarda granica. */
export function extendedShiftEnd(visitEndMinute: number, hardEndMinute: number): number {
    return Math.min(hardEndMinute, Math.ceil(visitEndMinute / 5) * 5);
}

export interface BusyRange {
    startMinute: number;
    endMinute: number;
    kind: "VISIT" | "BLOCK";
}

export interface TailWindow {
    startMinute: number;
    inShiftMinutes: number;
    limits: OvertimeLimits;
}

/**
 * Ogon dnia barbera: wolny czas od ostatniego zajęcia (wizyta, przerwa, blokada) kończącego się przed końcem zmiany
 * aż do twardej granicy (kolejna wizyta po końcu zmiany, blokada, zamknięcie salonu).
 * Pozwala przyjąć walk-in, gdy do końca zmiany zostało < 15 min albo zmiana już minęła.
 * null = brak miejsca nawet na nadgodziny.
 */
export function computeTailWindow(input: {
    workStartMinute: number;
    workEndMinute: number;
    closingMinute: number;
    earliestMinute: number;
    busy: BusyRange[];
}): TailWindow | null {
    const { workStartMinute, workEndMinute, closingMinute } = input;
    let start = Math.max(input.earliestMinute, workStartMinute);
    const sorted = [...input.busy].filter((b) => b.endMinute > b.startMinute).sort((a, b) => a.startMinute - b.startMinute);
    for (const b of sorted) {
        if (b.startMinute < Math.max(start, workEndMinute) && b.endMinute > start) start = b.endMinute;
    }
    const after = sorted.filter((b) => b.startMinute >= start);
    const nextVisit = after.find((b) => b.kind === "VISIT")?.startMinute ?? null;
    const nextBlock = after.find((b) => b.kind === "BLOCK")?.startMinute ?? null;
    start = Math.ceil(start / 5) * 5;
    const limits = pickHardEnd({ workEndMinute, closingMinute: Math.max(closingMinute, workEndMinute), nextVisitMinute: nextVisit, nextBlockMinute: nextBlock });
    if (start + WALKIN_SLOT > limits.hardEndMinute) return null;
    return { startMinute: start, inShiftMinutes: Math.max(0, workEndMinute - start), limits };
}

/** Okno „ogona” w formacie tablicy (gap = czas do końca zmiany). */
export function tailAsWindow(tail: TailWindow, nowMinute: number): FreeWindow {
    return { startMinute: tail.startMinute, gapMinutes: tail.inShiftMinutes, isNow: tail.startMinute <= nowMinute + WALKIN_GRACE };
}
