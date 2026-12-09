/** Formułka odpowiedzi na opinię (edytowana w Opinie i FAQ → Formułki). */
export interface ReviewReplyTemplateItem {
    id: string;
    label: string;
    text: string;
    minRating: number;
    maxRating: number;
    order: number;
}

export const TEMPLATE_VARIABLES = [
    { token: "{imie}", description: "imię klienta" },
    { token: "{barber}", description: "imię barbera" },
] as const;

/** Wstawia imię klienta i barbera do formułki. */
export function fillReviewTemplate(text: string, vars: { firstName: string; barberName: string }): string {
    return text.replace(/\{imie\}/g, vars.firstName || "Dziękujemy").replace(/\{barber\}/g, vars.barberName || "Nasz barber");
}

/** Czy formułka pasuje do oceny opinii (zakres minRating–maxRating). */
export function templateMatchesRating(t: Pick<ReviewReplyTemplateItem, "minRating" | "maxRating">, rating: number): boolean {
    return rating >= t.minRating && rating <= t.maxRating;
}

/**
 * Formułki do wyboru przy opinii: najpierw pasujące do oceny, potem pozostałe, w obu grupach w ustalonej kolejności.
 * @param templates - Wszystkie formułki.
 * @param rating - Ocena opinii (1–5).
 */
export function splitTemplatesForRating(templates: ReviewReplyTemplateItem[], rating: number): { matching: ReviewReplyTemplateItem[]; other: ReviewReplyTemplateItem[] } {
    const sorted = [...templates].sort((a, b) => a.order - b.order);
    return {
        matching: sorted.filter((t) => templateMatchesRating(t, rating)),
        other: sorted.filter((t) => !templateMatchesRating(t, rating)),
    };
}

export type ReplyTemplateInput = Pick<ReviewReplyTemplateItem, "label" | "text" | "minRating" | "maxRating">;

/** Sprawdza dane formułki: nazwa 2–60 znaków, treść 5–1000 znaków, zakres ocen 1–5 (od ≤ do). */
export function validateReplyTemplate(input: ReplyTemplateInput): { value: ReplyTemplateInput } | { error: string } {
    const label = input.label.trim().replace(/\s+/g, " ");
    const text = input.text.trim();
    const minRating = Math.round(Number(input.minRating));
    const maxRating = Math.round(Number(input.maxRating));
    if (label.length < 2 || label.length > 60) return { error: "Nazwa formułki musi mieć od 2 do 60 znaków." };
    if (text.length < 5 || text.length > 1000) return { error: "Treść formułki musi mieć od 5 do 1000 znaków." };
    if (!(minRating >= 1 && maxRating <= 5 && minRating <= maxRating)) return { error: "Zakres ocen musi mieścić się w 1–5, od ≤ do." };
    return { value: { label, text, minRating, maxRating } };
}
