export const ANY_BARBER_ID = "any";

export interface DefaultBarberInput {
    barbers: { id: string }[];
    favoriteBarberId: string | null | undefined;
    selectedServices: { barbers: { id: string }[] }[];
}

export type DefaultBarberResult = { barberId: string; notice: "FAVORITE_CANNOT_PERFORM" | null };

const performs = (service: { barbers: { id: string }[] }, barberId: string) =>
    service.barbers.length === 0 || service.barbers.some((b) => b.id === barberId);

/**
 * Domyślny barber w rezerwacji: ulubiony, jeśli wykonuje wybrane usługi, w przeciwnym razie „Dowolny barber”
 * (albo jedyny barber) z informacją, że ulubiony nie wykonuje tych usług.
 */
export function resolveDefaultBarber(input: DefaultBarberInput): DefaultBarberResult {
    const fallback = input.barbers.length > 1 ? ANY_BARBER_ID : (input.barbers[0]?.id ?? "");
    const fav = input.favoriteBarberId ? input.barbers.find((b) => b.id === input.favoriteBarberId) : undefined;
    if (!fav) return { barberId: fallback, notice: null };
    if (input.selectedServices.every((s) => performs(s, fav.id))) return { barberId: fav.id, notice: null };
    return { barberId: fallback, notice: "FAVORITE_CANNOT_PERFORM" };
}

/**
 * Kolejność przydziału przy „Dowolny barber”: ulubiony barber klienta, potem najmniej zajętych minut w dniu,
 * przy równym obciążeniu losowo.
 * @param barberIds - Barberzy wolni o wybranej godzinie.
 * @param options.favoriteBarberId - Ulubiony barber klienta.
 * @param options.busyMinutes - Zajęte minuty barberów w tym dniu.
 * @param options.random - Źródło losowości (domyślnie Math.random).
 */
export function orderAnyBarbers(
    barberIds: string[],
    options: { favoriteBarberId?: string | null; busyMinutes: Map<string, number>; random?: () => number }
): string[] {
    const random = options.random ?? Math.random;
    const shuffled = [...barberIds];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const fav = options.favoriteBarberId ?? null;
    return shuffled.sort((a, b) => {
        if (a === fav) return -1;
        if (b === fav) return 1;
        return (options.busyMinutes.get(a) ?? 0) - (options.busyMinutes.get(b) ?? 0);
    });
}
