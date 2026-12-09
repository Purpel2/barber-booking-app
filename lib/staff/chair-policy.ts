import { hasPermission, type CurrentUserWithStaff } from "@/lib/auth/has-permission";

export type ChairActorScope = "ADMIN" | "RECEPTION" | "OWN_CHAIR";

export type ChairAccess = { allowed: true; scope: ChairActorScope } | { allowed: false; error: string };

type Actor = Pick<CurrentUserWithStaff, "role" | "staffRole" | "customPermissions" | "barber">;

const isReception = (user: Actor) => !user.barber && hasPermission(user as CurrentUserWithStaff, "MANAGE_APPOINTMENTS");

/** Dostęp do wizyty z poziomu stanowiska (podgląd szczegółów klienta, start wizyty, notatki). */
export function chairAccessFor(user: Actor, reservationBarberId: string): ChairAccess {
    if (user.role === "ADMIN") return { allowed: true, scope: "ADMIN" };
    if (user.role !== "STAFF") return { allowed: false, error: "Brak uprawnień." };
    if (user.barber?.id && user.barber.id === reservationBarberId) return { allowed: true, scope: "OWN_CHAIR" };
    if (isReception(user)) return { allowed: true, scope: "RECEPTION" };
    return { allowed: false, error: "To nie jest Twoja wizyta." };
}

/**
 * Rozliczenie wizyty (kasa). Barber rozlicza wyłącznie własne wizyty, w zakresie „przy fotelu”
 * (zarezerwowane usługi + napiwek + forma płatności). Rabaty ręczne – recepcja/administrator.
 */
export function checkoutAccessFor(user: Actor, reservationBarberId: string): ChairAccess {
    if (!hasPermission(user as CurrentUserWithStaff, "MANAGE_APPOINTMENTS")) {
        return { allowed: false, error: "Brak uprawnień do rozliczania wizyt." };
    }
    const access = chairAccessFor(user, reservationBarberId);
    if (!access.allowed) return { allowed: false, error: "Możesz rozliczać tylko własne wizyty." };
    return access;
}

/** Oznaczenie / cofnięcie nieobecności: własna wizyta albo uprawnienie MANAGE_NO_SHOW. */
export function noShowAccessFor(user: Actor, reservationBarberId: string): ChairAccess {
    if (user.role === "ADMIN") return { allowed: true, scope: "ADMIN" };
    if (user.role !== "STAFF") return { allowed: false, error: "Brak uprawnień." };
    if (user.barber?.id && user.barber.id === reservationBarberId) return { allowed: true, scope: "OWN_CHAIR" };
    if (hasPermission(user as CurrentUserWithStaff, "MANAGE_NO_SHOW")) return { allowed: true, scope: "RECEPTION" };
    return { allowed: false, error: "Brak uprawnień do oznaczania nieobecności na cudzych wizytach." };
}

export interface CheckoutScopeInput {
    discountType: "NONE" | "PERCENTAGE" | "FIXED";
    discountValue: number;
}

/** Kasa „przy fotelu”: tylko zarezerwowane usługi, napiwek i forma płatności. */
export function validateChairCheckoutScope(scope: ChairActorScope, input: CheckoutScopeInput): string | null {
    if (scope !== "OWN_CHAIR") return null;
    if (input.discountType !== "NONE" && input.discountValue > 0) return "Rabat ręczny nalicza recepcja.";
    return null;
}
