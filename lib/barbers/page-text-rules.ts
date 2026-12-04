export const BARBER_QUOTE_MAX = 200;
export const BARBER_FULL_BIO_MAX = 3000;
export const BARBER_SPECIALTIES_MAX = 8;
export const BARBER_SPECIALTY_MAX_LENGTH = 40;

export interface BarberPageTexts {
    quote?: string;
    fullBio?: string;
    specialties?: string[];
}

/** Specjalizacje bez pustych pozycji i powtórzeń (wielkość liter bez znaczenia), z przyciętymi spacjami. */
export function normalizeSpecialties(list: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of list) {
        const item = raw.trim().replace(/\s+/g, " ");
        const key = item.toLocaleLowerCase("pl-PL");
        if (!item || seen.has(key)) continue;
        seen.add(key);
        out.push(item);
    }
    return out;
}

/** Zwraca komunikat błędu, gdy treści strony Barberzy (cytat, pełna biografia, specjalizacje) przekraczają limity, w przeciwnym razie null. */
export function validateBarberPageTexts(texts: BarberPageTexts): string | null {
    if (texts.quote && texts.quote.trim().length > BARBER_QUOTE_MAX) return `Cytat może mieć najwyżej ${BARBER_QUOTE_MAX} znaków.`;
    if (texts.fullBio && texts.fullBio.trim().length > BARBER_FULL_BIO_MAX) return `Pełna biografia może mieć najwyżej ${BARBER_FULL_BIO_MAX} znaków.`;
    if (texts.specialties) {
        const list = normalizeSpecialties(texts.specialties);
        if (list.length > BARBER_SPECIALTIES_MAX) return `Można dodać najwyżej ${BARBER_SPECIALTIES_MAX} specjalizacji.`;
        if (list.some((s) => s.length > BARBER_SPECIALTY_MAX_LENGTH)) return `Specjalizacja może mieć najwyżej ${BARBER_SPECIALTY_MAX_LENGTH} znaków.`;
    }
    return null;
}
