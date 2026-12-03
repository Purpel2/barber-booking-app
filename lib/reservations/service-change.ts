import { computeBookingDuration, type QuoteLine } from "@/lib/pricing/booking-quote";

export interface CurrentLine {
    id: string;
    serviceId: string;
    priceAtBooking: number;
    duration: number;
    bufferTime: number;
}

export interface ServiceChangePlan {
    keepLineIds: string[];
    removeLineIds: string[];
    addLines: QuoteLine[];
    totalPrice: number;
    blockMinutes: number;
    priceDelta: number;
    toCollect: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Plan zmiany usług wizyty: nowe pozycje, ceny, długość i dopłata albo komunikat błędu. */
export function planServiceChange(input: {
    current: CurrentLine[];
    newServiceIds: string[];
    quotedNew: QuoteLine[];
    prepaidOnline: number;
}): { error: string } | ServiceChangePlan {
    const ids = [...new Set(input.newServiceIds)];
    if (ids.length === 0) return { error: "Wizyta musi mieć co najmniej jedną usługę." };
    if (ids.length > 10) return { error: "Maksymalnie 10 usług w jednej wizycie." };

    const keep = input.current.filter((l) => ids.includes(l.serviceId));
    const remove = input.current.filter((l) => !ids.includes(l.serviceId));
    const keptIds = new Set(keep.map((l) => l.serviceId));
    const addLines = input.quotedNew.filter((l) => ids.includes(l.serviceId) && !keptIds.has(l.serviceId));
    if (keep.length + addLines.length !== ids.length) return { error: "Część usług jest niedostępna u tego barbera." };
    if (remove.length === 0 && addLines.length === 0) return { error: "Nie wprowadzono zmian." };

    const totalPrice = round2(keep.reduce((a, l) => a + l.priceAtBooking, 0) + addLines.reduce((a, l) => a + l.finalPrice, 0));
    const { blockMinutes } = computeBookingDuration([
        ...keep.map((l) => ({ duration: l.duration, bufferTime: l.bufferTime })),
        ...addLines.map((l) => ({ duration: l.duration, bufferTime: l.bufferTime })),
    ]);
    const before = round2(input.current.reduce((a, l) => a + l.priceAtBooking, 0));
    const prepaid = round2(input.prepaidOnline);
    if (prepaid > 0 && totalPrice < prepaid) {
        return { error: `Wizyta jest opłacona online (${prepaid.toFixed(2)} zł). Nie można zmniejszyć jej wartości — zwrot różnicy wystaw w Transakcjach.` };
    }
    return {
        keepLineIds: keep.map((l) => l.id),
        removeLineIds: remove.map((l) => l.id),
        addLines,
        totalPrice,
        blockMinutes,
        priceDelta: round2(totalPrice - before),
        toCollect: prepaid > 0 ? round2(totalPrice - prepaid) : 0,
    };
}

/** Kwota usług do rozliczenia przy kasie: bez przedpłaty — całość; z przedpłatą online — tylko dopłata za zmianę. */
export function servicesDueAtCheckout(servicesTotal: number, prepaidOnline: number): number {
    return prepaidOnline > 0 ? Math.max(0, round2(servicesTotal - prepaidOnline)) : round2(servicesTotal);
}
