export interface InquiryMatchCandidate {
    id: string;
    fullName: string;
    email: string | null;
    phoneBody: string;
    isGuest: boolean;
}

export interface InquiryMatchInput {
    id: string;
    email: string;
    phone: string | null;
}

export interface MatchedClient {
    id: string;
    fullName: string;
}

/** Ostatnie 9 cyfr (numer krajowy PL) albo null, gdy cyfr jest za mało, żeby dopasowanie miało sens. */
export function phoneKey(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const digits = raw.replace(/\D/g, "");
    return digits.length >= 9 ? digits.slice(-9) : null;
}

/** Znormalizowany e-mail do dopasowań (małe litery) albo null. */
export const emailKey = (raw: string | null | undefined): string | null => {
    const v = raw?.trim().toLowerCase();
    return v ? v : null;
};

/**
 * Zwraca mapę inquiryId → klient. E-mail wygrywa z telefonem; przy telefonie
 * konto pełne wygrywa z gościem, a niejednoznaczne dopasowanie (dwa konta pełne
 * z tym samym numerem) nie jest linkowane — lepiej brak linku niż zły profil.
 */
export function matchInquiriesToClients(inquiries: InquiryMatchInput[], candidates: InquiryMatchCandidate[]): Map<string, MatchedClient> {
    const byEmail = new Map<string, InquiryMatchCandidate>();
    const byPhone = new Map<string, InquiryMatchCandidate[]>();
    for (const c of candidates) {
        const e = emailKey(c.email);
        if (e) byEmail.set(e, c);
        const p = phoneKey(c.phoneBody);
        if (p) byPhone.set(p, [...(byPhone.get(p) ?? []), c]);
    }

    const out = new Map<string, MatchedClient>();
    for (const inq of inquiries) {
        const e = emailKey(inq.email);
        const viaEmail = e ? byEmail.get(e) : undefined;
        if (viaEmail) {
            out.set(inq.id, { id: viaEmail.id, fullName: viaEmail.fullName });
            continue;
        }
        const p = phoneKey(inq.phone);
        const list = p ? byPhone.get(p) ?? [] : [];
        const full = list.filter((c) => !c.isGuest);
        const pick = full.length === 1 ? full[0] : full.length === 0 && list.length === 1 ? list[0] : undefined;
        if (pick) out.set(inq.id, { id: pick.id, fullName: pick.fullName });
    }
    return out;
}
