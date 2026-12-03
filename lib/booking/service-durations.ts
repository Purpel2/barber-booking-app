import { computeBookingDuration } from "@/lib/pricing/booking-quote";

export interface DurationService {
    id: string;
    duration: number;
    bufferTime: number | null;
    barbers: { id: string }[];
    barberOverrides: { barberId: string; customDuration: number | null; customBuffer: number | null }[];
}

/** Barber wykonuje wszystkie wybrane usługi. */
export function barberPerformsAll(services: DurationService[], barberId: string): boolean {
    return services.every((s) => s.barbers.length === 0 || s.barbers.some((b) => b.id === barberId));
}

/** Długość blokady w kalendarzu u danego barbera (czasy z jego nadpisań + jeden bufor). */
export function blockMinutesFor(services: DurationService[], barberId: string): number {
    return computeBookingDuration(
        services.map((s) => {
            const o = s.barberOverrides.find((x) => x.barberId === barberId);
            return { duration: o?.customDuration ?? s.duration, bufferTime: o?.customBuffer ?? s.bufferTime ?? 15 };
        })
    ).blockMinutes;
}
