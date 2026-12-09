export interface WalkInPrefill {
    date: string;
    guestName: string;
    guestPhone: string;
    serviceIds: string[];
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;

/** Link do kalendarza z danymi walk-inu do wypełnienia nowej wizyty. */
export function buildWalkInPrefillHref(p: WalkInPrefill): string {
    const q = new URLSearchParams({ date: p.date, prefill: "walkin" });
    if (p.guestName.trim()) q.set("name", p.guestName.trim());
    if (p.guestPhone.trim()) q.set("phone", p.guestPhone.trim());
    if (p.serviceIds.length) q.set("services", p.serviceIds.join(","));
    return `/admin/calendar?${q.toString()}`;
}

/** Walidacja parametrów (adres może być dowolnie zmieniony) – null, gdy to nie jest przejście z walk-in. */
export function parseWalkInPrefill(sp: { prefill?: string; date?: string; name?: string; phone?: string; services?: string }): WalkInPrefill | null {
    if (sp.prefill !== "walkin" || !sp.date || !DAY_RE.test(sp.date)) return null;
    return {
        date: sp.date,
        guestName: (sp.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
        guestPhone: (sp.phone ?? "").replace(/[^\d+ ]/g, "").trim().slice(0, 20),
        serviceIds: (sp.services ?? "").split(",").filter((s) => ID_RE.test(s)).slice(0, 10),
    };
}
