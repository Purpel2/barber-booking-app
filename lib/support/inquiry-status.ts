export type InquiryStatus = "NEW" | "ANSWERED" | "CLOSED" | "ARCHIVED";
export type InquiryEvent = "CLIENT_MESSAGE" | "SALON_REPLY" | "CLOSE" | "ARCHIVE" | "RESTORE";

export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = {
    NEW: "Czeka na odpowiedź salonu",
    ANSWERED: "Salon odpowiedział",
    CLOSED: "Zamknięte",
    ARCHIVED: "Zamknięte",
};

/** Status zgłoszenia z bazy (nieznana wartość traktowana jako nowe). */
export function normalizeInquiryStatus(s: string): InquiryStatus {
    return s === "ANSWERED" || s === "CLOSED" || s === "ARCHIVED" ? s : "NEW";
}

/**
 * Przejścia: nowa wiadomość klienta zawsze wraca do salonu (także po zamknięciu – „dopisz coś jeszcze”),
 * odpowiedź salonu czeka na klienta, zamknąć może każda strona. Przywrócenie z archiwum: wg tego, kto mówił ostatni.
 */
export function nextInquiryStatus(current: InquiryStatus, event: InquiryEvent, lastAuthor: "CLIENT" | "SALON" | null = null): InquiryStatus {
    switch (event) {
        case "CLIENT_MESSAGE":
            return "NEW";
        case "SALON_REPLY":
            return "ANSWERED";
        case "CLOSE":
            return "CLOSED";
        case "ARCHIVE":
            return "ARCHIVED";
        case "RESTORE":
            return current === "ARCHIVED" ? (lastAuthor === "SALON" ? "ANSWERED" : "NEW") : current;
    }
}

export const INQUIRY_BODY_LIMITS = { min: 2, max: 2000 } as const;

/** Treść wiadomości zgłoszenia po walidacji długości albo komunikat błędu. */
export function validateInquiryBody(raw: string): { body: string } | { error: string } {
    const body = raw.trim();
    if (body.length < INQUIRY_BODY_LIMITS.min) return { error: "Wiadomość jest za krótka." };
    if (body.length > INQUIRY_BODY_LIMITS.max) return { error: `Wiadomość może mieć maks. ${INQUIRY_BODY_LIMITS.max} znaków.` };
    return { body };
}

/** Klient ma nieprzeczytaną odpowiedź salonu. */
export function hasUnreadSalonReply(messages: { authorRole: string; createdAt: Date | string }[], clientLastReadAt: Date | string | null): boolean {
    const lastSalon = [...messages].reverse().find((m) => m.authorRole === "SALON");
    if (!lastSalon) return false;
    return !clientLastReadAt || new Date(lastSalon.createdAt).getTime() > new Date(clientLastReadAt).getTime();
}
