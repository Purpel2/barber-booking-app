
export interface OfferSnapshot {
    status: string;
    snapshotStartTime: Date;
    snapshotBarberId: string;
    expiresAt: Date;
}

export interface OfferReservationState {
    status: string;
    startTime: Date;
    barberId: string;
}

export const OFFER_ACTIVE_RESERVATION = ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] as const;

export type OfferState =
    | { kind: "OPEN" }
    | { kind: "USED"; resolution: "RESCHEDULED" | "CANCELLED" }
    | { kind: "UPDATED_BY_SALON"; cancelled: boolean; bySalon: boolean }
    | { kind: "EXPIRED" };

/** Stan propozycji zmiany terminu: otwarta, wykorzystana albo nieaktualna, bo salon zmienił wizytę. */
export function offerState(offer: OfferSnapshot, reservation: OfferReservationState | null, now = new Date()): OfferState {
    if (offer.status === "RESCHEDULED" || offer.status === "CANCELLED") return { kind: "USED", resolution: offer.status };
    if (!reservation) return { kind: "UPDATED_BY_SALON", cancelled: true, bySalon: true };
    if (offer.status === "SUPERSEDED") return { kind: "UPDATED_BY_SALON", cancelled: reservation.status === "CANCELLED", bySalon: true };
    const active = (OFFER_ACTIVE_RESERVATION as readonly string[]).includes(reservation.status);
    if (!active) return { kind: "UPDATED_BY_SALON", cancelled: reservation.status === "CANCELLED", bySalon: false };
    if (reservation.startTime.getTime() !== offer.snapshotStartTime.getTime() || reservation.barberId !== offer.snapshotBarberId) {
        return { kind: "UPDATED_BY_SALON", cancelled: false, bySalon: false };
    }
    if (now.getTime() >= offer.expiresAt.getTime()) return { kind: "EXPIRED" };
    return { kind: "OPEN" };
}
