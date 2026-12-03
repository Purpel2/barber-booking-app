import { minutesToTimeString } from "@/lib/time-utils";

export type BarberNowState = "BUSY" | "FREE" | "BREAK" | "OFF" | "BEFORE_SHIFT" | "AFTER_SHIFT";

export interface TodayBarberSlot {
    id: string;
    startMinute: number;
    endMinute: number;
    startTime: string;
    endTime: string;
    clientName: string;
    serviceName: string;
    status: string;
    paymentStatus: string | null;
    needsCheckout: boolean;
}

export interface TodayBarberTimeline {
    barberId: string;
    name: string;
    imageUrl: string | null;
    isWorking: boolean;
    workStartMinute: number | null;
    workEndMinute: number | null;
    breaks: { startMinute: number; endMinute: number }[];
    slots: TodayBarberSlot[];
    utilizationPercent: number;
    nowState: BarberNowState;
    current: { reservationId: string; clientName: string; endTime: string } | null;
    next: { reservationId: string; clientName: string; serviceName: string; time: string; minutesUntil: number } | null;
    freeUntil: string | null;
}

export interface TodayCounts {
    appointments: number;
    completed: number;
    inProgress: number;
    upcoming: number;
    cancellations: number;
    noShows: number;
    toSettle: number;
}

export interface TodayBoardBarberInput {
    id: string;
    name: string;
    imageUrl: string | null;
    breakStartMinute: number | null;
    breakEndMinute: number | null;
    schedule: {
        startMinute: number;
        endMinute: number;
        isWorking: boolean;
        breaks: { startMinute: number; endMinute: number }[];
    } | null;
    override: { startMinute: number; endMinute: number; isWorking: boolean } | null;
    isDayOff: boolean;
}

export interface TodayBoardReservationInput {
    id: string;
    barberId: string;
    startMinute: number;
    endMinute: number;
    status: string;
    paymentStatus: string | null;
    clientName: string;
    serviceName: string;
}

const ACTIVE_STATUSES = new Set(["CONFIRMED", "IN_PROGRESS", "COMPLETED", "PENDING_PAYMENT"]);
const OPEN_STATUSES = new Set(["CONFIRMED", "IN_PROGRESS"]);

const FALLBACK_START = 8 * 60;
const FALLBACK_END = 18 * 60;

/** Okno pracy barbera dziś: urlop → nadpisanie dnia → grafik tygodniowy → domyślne godziny. */
export function resolveWorkWindow(
    barber: TodayBoardBarberInput,
    dayOfWeek: number
): { isWorking: boolean; start: number | null; end: number | null; breaks: { startMinute: number; endMinute: number }[] } {
    if (barber.isDayOff) return { isWorking: false, start: null, end: null, breaks: [] };

    const breaks: { startMinute: number; endMinute: number }[] = [...(barber.schedule?.breaks ?? [])];
    if (
        barber.breakStartMinute != null &&
        barber.breakEndMinute != null &&
        barber.breakEndMinute > barber.breakStartMinute &&
        !breaks.some((b) => b.startMinute === barber.breakStartMinute && b.endMinute === barber.breakEndMinute)
    ) {
        breaks.push({ startMinute: barber.breakStartMinute, endMinute: barber.breakEndMinute });
    }

    if (barber.override) {
        return barber.override.isWorking
            ? { isWorking: true, start: barber.override.startMinute, end: barber.override.endMinute, breaks }
            : { isWorking: false, start: null, end: null, breaks: [] };
    }
    if (barber.schedule) {
        return barber.schedule.isWorking
            ? { isWorking: true, start: barber.schedule.startMinute, end: barber.schedule.endMinute, breaks }
            : { isWorking: false, start: null, end: null, breaks: [] };
    }
    return dayOfWeek === 7
        ? { isWorking: false, start: null, end: null, breaks: [] }
        : { isWorking: true, start: FALLBACK_START, end: FALLBACK_END, breaks };
}

/** Oś dnia per barber ze stanem "teraz", najbliższą wizytą i obłożeniem. */
export function buildBarberTimelines(input: {
    barbers: TodayBoardBarberInput[];
    reservations: TodayBoardReservationInput[];
    nowMinute: number;
    dayOfWeek: number;
}): TodayBarberTimeline[] {
    const { barbers, reservations, nowMinute, dayOfWeek } = input;

    return barbers.map((barber) => {
        const work = resolveWorkWindow(barber, dayOfWeek);
        const own = reservations
            .filter((r) => r.barberId === barber.id && ACTIVE_STATUSES.has(r.status))
            .sort((a, b) => a.startMinute - b.startMinute);

        const slots: TodayBarberSlot[] = own.map((r) => ({
            id: r.id,
            startMinute: r.startMinute,
            endMinute: r.endMinute,
            startTime: minutesToTimeString(r.startMinute),
            endTime: minutesToTimeString(r.endMinute),
            clientName: r.clientName,
            serviceName: r.serviceName,
            status: r.status,
            paymentStatus: r.paymentStatus,
            needsCheckout: OPEN_STATUSES.has(r.status) && r.endMinute <= nowMinute,
        }));

        let utilizationPercent = 0;
        if (work.isWorking && work.start != null && work.end != null && work.end > work.start) {
            const breakMinutes = work.breaks.reduce(
                (acc, b) => acc + Math.max(0, Math.min(b.endMinute, work.end!) - Math.max(b.startMinute, work.start!)),
                0
            );
            const capacity = Math.max(1, work.end - work.start - breakMinutes);
            const booked = slots.reduce(
                (acc, s) => acc + Math.max(0, Math.min(s.endMinute, work.end!) - Math.max(s.startMinute, work.start!)),
                0
            );
            utilizationPercent = Math.min(100, Math.round((booked / capacity) * 100));
        }

        const currentSlot =
            slots.find((s) => s.status === "IN_PROGRESS") ??
            slots.find(
                (s) =>
                    OPEN_STATUSES.has(s.status) && s.startMinute <= nowMinute && s.endMinute > nowMinute
            ) ??
            null;

        const nextSlot =
            slots.find((s) => s.status === "CONFIRMED" && s.startMinute > nowMinute && s.id !== currentSlot?.id) ?? null;

        const onBreak = work.breaks.find((b) => b.startMinute <= nowMinute && b.endMinute > nowMinute);

        let nowState: BarberNowState;
        if (!work.isWorking) nowState = "OFF";
        else if (currentSlot) nowState = "BUSY";
        else if (work.start != null && nowMinute < work.start) nowState = "BEFORE_SHIFT";
        else if (work.end != null && nowMinute >= work.end) nowState = "AFTER_SHIFT";
        else if (onBreak) nowState = "BREAK";
        else nowState = "FREE";

        let freeUntil: string | null = null;
        if (nowState === "FREE" && work.end != null) {
            const nextBreak = work.breaks
                .filter((b) => b.startMinute > nowMinute)
                .sort((a, b) => a.startMinute - b.startMinute)[0];
            const candidates = [work.end, nextSlot?.startMinute, nextBreak?.startMinute].filter(
                (m): m is number => typeof m === "number"
            );
            freeUntil = minutesToTimeString(Math.min(...candidates));
        }

        return {
            barberId: barber.id,
            name: barber.name,
            imageUrl: barber.imageUrl,
            isWorking: work.isWorking,
            workStartMinute: work.start,
            workEndMinute: work.end,
            breaks: work.breaks,
            slots,
            utilizationPercent,
            nowState,
            current: currentSlot
                ? { reservationId: currentSlot.id, clientName: currentSlot.clientName, endTime: currentSlot.endTime }
                : null,
            next: nextSlot
                ? {
                      reservationId: nextSlot.id,
                      clientName: nextSlot.clientName,
                      serviceName: nextSlot.serviceName,
                      time: nextSlot.startTime,
                      minutesUntil: nextSlot.startMinute - nowMinute,
                  }
                : null,
            freeUntil,
        };
    });
}

/** Liczniki dnia (odwołane i no-show liczone osobno, poza "Wizyty dziś"). */
export function computeTodayCounts(reservations: TodayBoardReservationInput[], nowMinute: number): TodayCounts {
    const counts: TodayCounts = {
        appointments: 0,
        completed: 0,
        inProgress: 0,
        upcoming: 0,
        cancellations: 0,
        noShows: 0,
        toSettle: 0,
    };
    for (const r of reservations) {
        if (r.status === "CANCELLED") {
            counts.cancellations += 1;
            continue;
        }
        if (r.status === "NO_SHOW") {
            counts.noShows += 1;
            continue;
        }
        counts.appointments += 1;
        if (r.status === "COMPLETED") counts.completed += 1;
        if (r.status === "IN_PROGRESS") counts.inProgress += 1;
        if (r.status === "CONFIRMED" && r.startMinute > nowMinute) counts.upcoming += 1;
        if (OPEN_STATUSES.has(r.status) && r.endMinute <= nowMinute) counts.toSettle += 1;
    }
    return counts;
}
