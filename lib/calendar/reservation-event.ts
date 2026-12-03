import type { PublicSalonProfile } from "@/lib/settings/public-settings";
import type { IcsEvent } from "./ics";

/** Wizyta → wydarzenie kalendarza (bez bufora: koniec = start + czas usług). */
export function reservationToEvent(
    r: { id: string; startTime: Date; durationMinutes: number; barberName: string; services: string[] },
    salon: PublicSalonProfile | null,
    origin: string
): IcsEvent {
    const name = salon?.name ?? "Fresh Cut Barbershop";
    return {
        uid: `${r.id}@freshcut`,
        start: r.startTime,
        end: new Date(r.startTime.getTime() + Math.max(15, r.durationMinutes) * 60_000),
        title: `${name}: ${r.services.join(" + ")}`,
        description: `Barber: ${r.barberName}. Zmiana terminu lub odwołanie: ${origin}/profile/appointments`,
        location: salon ? `${salon.addressStreet}, ${salon.addressPostalCode} ${salon.addressCity}` : name,
        url: `${origin}/profile/appointments`,
    };
}
