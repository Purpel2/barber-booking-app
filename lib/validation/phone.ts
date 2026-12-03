export const SUPPORTED_PHONE_PREFIXES = ["+48", "+44", "+49", "+420", "+1"] as const;

export type PhoneValidation = { ok: true; phonePrefix: string; phoneBody: string } | { ok: false; error: string };

/** Waliduje i normalizuje numer telefonu (numer kierunkowy i numer bez spacji i prefiksu). */
export function validatePhone(prefixRaw: string | null | undefined, bodyRaw: string | null | undefined): PhoneValidation {
    const phonePrefix = (prefixRaw ?? "").trim() || "+48";
    let body = (bodyRaw ?? "").replace(/[\s()-]/g, "");
    if (!(SUPPORTED_PHONE_PREFIXES as readonly string[]).includes(phonePrefix)) {
        return { ok: false, error: "Nieobsługiwany numer kierunkowy." };
    }
    const bare = phonePrefix.slice(1);
    if (body.startsWith(phonePrefix)) body = body.slice(phonePrefix.length);
    else if (body.startsWith(`00${bare}`)) body = body.slice(bare.length + 2);
    if (!/^\d+$/.test(body)) return { ok: false, error: "Numer telefonu może zawierać tylko cyfry." };
    if (phonePrefix === "+48") {
        if (!/^[1-9]\d{8}$/.test(body)) return { ok: false, error: "Polski numer telefonu musi mieć 9 cyfr (np. 600 100 200)." };
    } else if (body.length < 6 || body.length > 12) {
        return { ok: false, error: "Numer telefonu musi mieć od 6 do 12 cyfr." };
    }
    return { ok: true, phonePrefix, phoneBody: body };
}
