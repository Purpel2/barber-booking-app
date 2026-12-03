
/** Pora dnia z zapisu do kolejki: rano = przed 12:00, po południu = od 12:00. */
export function matchesTimeRange(range: string, startMinute: number): boolean {
    if (range === "MORNING") return startMinute < 12 * 60;
    if (range === "AFTERNOON") return startMinute >= 12 * 60;
    return true;
}

/** Wpis pasuje do zwolnionego terminu: ten dzień, ten barber albo „dowolny”, pora dnia. */
export function entryMatchesSlot(
    entry: { status: string; targetDate: string | null; barberId: string; timeRange: string },
    slot: { date: string; barberId: string; startMinute: number }
): boolean {
    return (
        entry.status === "WAITING" &&
        entry.targetDate === slot.date &&
        (entry.barberId === slot.barberId || entry.barberId === "any") &&
        matchesTimeRange(entry.timeRange, slot.startMinute)
    );
}

/** Link z oferty do gotowej rezerwacji (barber, usługi, dzień, godzina wpisane; id wpisu zamyka kolejkę po zapisie). */
export function offerBookingPath(entryId: string, slot: { barberId: string; date: string; time: string }, serviceIds: string[]): string {
    const q = new URLSearchParams({ barber: slot.barberId, date: slot.date, time: slot.time, waitlist: entryId });
    if (serviceIds.length) q.set("serviceIds", serviceIds.join(","));
    return `/reservations?${q.toString()}`;
}

/** Czy oferta nachodzi na zarezerwowany termin (ten sam barber, nakładające się godziny; bez końca — sam start). */
export function offerOverlaps(
    offer: { barberId?: string; startTimeIso: string; endTimeIso?: string },
    booked: { barberId: string; start: Date; end: Date }
): boolean {
    if (offer.barberId && offer.barberId !== booked.barberId) return false;
    const start = new Date(offer.startTimeIso).getTime();
    const end = offer.endTimeIso ? new Date(offer.endTimeIso).getTime() : NaN;
    if (Number.isFinite(end) && end > start) return start < booked.end.getTime() && end > booked.start.getTime();
    return start >= booked.start.getTime() && start < booked.end.getTime();
}
