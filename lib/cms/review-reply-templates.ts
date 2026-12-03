export interface ReviewReplyTemplate {
    id: string;
    label: string;
    forRatings: number[];
    text: string;
}

export const REVIEW_REPLY_TEMPLATES: ReviewReplyTemplate[] = [
    {
        id: "thanks",
        label: "Podziękowanie",
        forRatings: [4, 5],
        text: "{imie}, dziękujemy za świetną opinię! {barber} bardzo się ucieszy. Do zobaczenia na kolejnej wizycie w Fresh Cut.",
    },
    {
        id: "thanks-short",
        label: "Krótko",
        forRatings: [4, 5],
        text: "Dziękujemy, {imie}! Miło nam, że wizyta się podobała.",
    },
    {
        id: "neutral",
        label: "Neutralna — zaproszenie",
        forRatings: [3],
        text: "{imie}, dziękujemy za szczerą ocenę. Chętnie dowiemy się, co możemy poprawić — napisz do nas lub powiedz przy kolejnej wizycie.",
    },
    {
        id: "apology",
        label: "Przeprosiny i kontakt",
        forRatings: [1, 2],
        text: "{imie}, przykro nam, że wizyta nie spełniła oczekiwań. Skontaktujemy się z Tobą, żeby to naprawić — zależy nam na Twojej opinii.",
    },
    {
        id: "follow-up",
        label: "Poprawka gratis",
        forRatings: [1, 2, 3],
        text: "{imie}, przepraszamy. Zapraszamy na bezpłatną poprawkę — zadzwoń do salonu, a umówimy dogodny termin.",
    },
];

/** Wstawia imię klienta i barbera do szablonu. */
export function fillReviewTemplate(text: string, vars: { firstName: string; barberName: string }): string {
    return text.replace(/\{imie\}/g, vars.firstName || "Dziękujemy").replace(/\{barber\}/g, vars.barberName || "Nasz barber");
}
