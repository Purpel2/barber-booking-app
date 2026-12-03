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
