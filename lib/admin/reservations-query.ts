import type { Prisma } from "@prisma/client";
import { addDaysToDayKey, warsawRangeBounds } from "@/lib/admin/warsaw-range";
import {
    PAYMENT_STATUSES,
    RESERVATION_STATUSES,
    RESERVATIONS_MAX_RANGE_DAYS,
    type ReservationsFilter,
    type ResolvedReservationsFilter,
} from "@/lib/admin/reservations-filter";

export { PAYMENT_STATUSES, RESERVATION_STATUSES, RESERVATIONS_MAX_RANGE_DAYS };
export type { ReservationsFilter, ResolvedReservationsFilter };

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Domyślnie: 7 dni wstecz – 30 dni naprzód. Nieprawidłowe wartości wracają do domyślnych. */
export function resolveReservationsFilter(input: ReservationsFilter, today: string): ResolvedReservationsFilter {
    let from = input.from && DAY_KEY_RE.test(input.from) ? input.from : addDaysToDayKey(today, -7);
    let to = input.to && DAY_KEY_RE.test(input.to) ? input.to : addDaysToDayKey(today, 30);
    if (from > to) [from, to] = [to, from];
    const maxTo = addDaysToDayKey(from, RESERVATIONS_MAX_RANGE_DAYS - 1);
    if (to > maxTo) to = maxTo;
    return {
        status: input.status && (input.status === "ALL" || RESERVATION_STATUSES.includes(input.status)) ? input.status : "ALL",
        paymentStatus:
            input.paymentStatus && (input.paymentStatus === "ALL" || PAYMENT_STATUSES.includes(input.paymentStatus)) ? input.paymentStatus : "ALL",
        barberId: input.barberId && input.barberId.length <= 64 ? input.barberId : "ALL",
        from,
        to,
        search: (input.search ?? "").trim().slice(0, 80),
    };
}

/** Warunek Prisma dla rejestru rezerwacji z filtrów (zakres dat, status, płatność, barber, wyszukiwanie po nazwisku, telefonie i e-mailu). */
export function reservationsWhere(f: ResolvedReservationsFilter): Prisma.ReservationWhereInput {
    const { start, end } = warsawRangeBounds(f.from, f.to);
    const digits = f.search.replace(/\D/g, "");
    return {
        startTime: { gte: start, lt: end },
        ...(f.status !== "ALL" ? { status: f.status } : {}),
        ...(f.paymentStatus !== "ALL" ? { paymentStatus: f.paymentStatus } : {}),
        ...(f.barberId !== "ALL" ? { barberId: f.barberId } : {}),
        ...(f.search
            ? {
                  OR: [
                      { user: { fullName: { contains: f.search, mode: "insensitive" as const } } },
                      { user: { email: { contains: f.search, mode: "insensitive" as const } } },
                      ...(digits.length >= 3 ? [{ user: { phoneBody: { contains: digits } } }] : []),
                      { id: { endsWith: f.search.toLowerCase() } },
                  ],
              }
            : {}),
    };
}
