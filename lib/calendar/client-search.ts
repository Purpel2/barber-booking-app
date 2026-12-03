import type { Prisma } from "@prisma/client";

export const CLIENT_SEARCH_MIN = 3;

export type ClientSearchQuery =
    | { kind: "phone"; digits: string }
    | { kind: "email"; value: string }
    | { kind: "name"; tokens: string[] };

/**
 * Rozpoznanie, czego szuka recepcja w pasku kalendarza: telefon (≥3 cyfry, bez liter),
 * e-mail (zawiera „@”) albo imię i nazwisko (każde słowo musi pasować).
 * Zwraca null, gdy zapytanie jest za krótkie.
 */
export function parseClientSearch(raw: string): ClientSearchQuery | null {
    const q = raw.trim();
    if (q.length < CLIENT_SEARCH_MIN) return null;
    if (q.includes("@")) return { kind: "email", value: q.toLowerCase() };
    if (!/\p{L}/u.test(q)) {
        let digits = q.replace(/\D/g, "");
        if (digits.length > 9 && digits.startsWith("48")) digits = digits.slice(2);
        if (digits.length > 9 && digits.startsWith("0048")) digits = digits.slice(4);
        return digits.length >= CLIENT_SEARCH_MIN ? { kind: "phone", digits } : null;
    }
    const tokens = q.split(/\s+/).filter((t) => t.length > 0).slice(0, 4);
    return { kind: "name", tokens };
}

/** Warunek Prisma na klienta (bez kont zarchiwizowanych). */
export function clientSearchWhere(query: ClientSearchQuery): Prisma.UserWhereInput {
    const base: Prisma.UserWhereInput = { isArchived: false };
    if (query.kind === "phone") return { ...base, phoneBody: { contains: query.digits } };
    if (query.kind === "email") return { ...base, email: { contains: query.value, mode: "insensitive" } };
    return {
        ...base,
        AND: query.tokens.map((t) => ({ fullName: { contains: t, mode: "insensitive" as const } })),
    };
}
