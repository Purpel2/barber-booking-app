export const STAFF_NOTIFICATION_CATEGORIES = [
    { id: "BOOKINGS", label: "Nowe rezerwacje", description: "Klient zarezerwował lub opłacił wizytę u Ciebie." },
    { id: "CHANGES", label: "Odwołania i zmiany terminu", description: "Klient lub salon odwołał albo przeniósł wizytę, albo klient nie przyszedł." },
    { id: "SCHEDULE", label: "Grafik i urlopy", description: "Zmiany w Twoim grafiku i decyzje w sprawie wniosków urlopowych." },
    { id: "REVIEWS", label: "Opinie klientów", description: "Nowa opinia o wizycie u Ciebie." },
    { id: "PORTFOLIO", label: "Portfolio", description: "Publikacja albo odrzucenie Twoich zdjęć." },
] as const;

export type StaffNotificationCategory = (typeof STAFF_NOTIFICATION_CATEGORIES)[number]["id"];
export type StaffNotificationChannel = "inApp" | "email";
export type PrivacyDefault = "AUTO" | "ALWAYS_MASKED" | "VISIBLE";

export const PRIVACY_DEFAULT_OPTIONS: { id: PrivacyDefault; label: string; description: string }[] = [
    { id: "AUTO", label: "Ukryte w trybie stanowiska", description: "Kwoty widoczne przy biurku, ukryte, gdy tablet stoi przy fotelu." },
    { id: "ALWAYS_MASKED", label: "Zawsze ukryte", description: "Kwoty odsłaniasz przyciskiem „Pokaż” na 15 s." },
    { id: "VISIBLE", label: "Zawsze widoczne", description: "Kwoty widoczne także w trybie stanowiska." },
];

export interface StaffSettings {
    notifications: Record<StaffNotificationCategory, Record<StaffNotificationChannel, boolean>>;
    stationModeDefault: boolean;
    privacyDefault: PrivacyDefault;
}

const CATEGORY_IDS = STAFF_NOTIFICATION_CATEGORIES.map((c) => c.id) as StaffNotificationCategory[];
const PRIVACY_IDS: PrivacyDefault[] = ["AUTO", "ALWAYS_MASKED", "VISIBLE"];

/** Domyślnie: wszystko w aplikacji (jak dotąd), e-mail tylko przy odwołaniach i zmianach terminu. */
export function defaultStaffSettings(): StaffSettings {
    return {
        notifications: {
            BOOKINGS: { inApp: true, email: false },
            CHANGES: { inApp: true, email: true },
            SCHEDULE: { inApp: true, email: false },
            PORTFOLIO: { inApp: true, email: false },
            REVIEWS: { inApp: true, email: false },
        },
        stationModeDefault: false,
        privacyDefault: "AUTO",
    };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Ustawienia stanowiska z danych zapisanych w bazie; nieznane i błędne pola są zastępowane wartościami domyślnymi. */
export function parseStaffSettings(raw: unknown): StaffSettings {
    const out = defaultStaffSettings();
    if (!isRecord(raw)) return out;
    if (isRecord(raw.notifications)) {
        for (const id of CATEGORY_IDS) {
            const c = raw.notifications[id];
            if (!isRecord(c)) continue;
            if (typeof c.inApp === "boolean") out.notifications[id].inApp = c.inApp;
            if (typeof c.email === "boolean") out.notifications[id].email = c.email;
        }
    }
    if (typeof raw.stationModeDefault === "boolean") out.stationModeDefault = raw.stationModeDefault;
    if (typeof raw.privacyDefault === "string" && PRIVACY_IDS.includes(raw.privacyDefault as PrivacyDefault)) {
        out.privacyDefault = raw.privacyDefault as PrivacyDefault;
    }
    return out;
}

/** Czy pracownik chce dostawać powiadomienia danej kategorii w danym kanale. */
export function wantsStaffNotification(raw: unknown, category: StaffNotificationCategory, channel: StaffNotificationChannel): boolean {
    return parseStaffSettings(raw).notifications[category][channel];
}

/** Kategoria powiadomienia barbera dla zdarzenia rezerwacji. */
export function staffCategoryForReservationEvent(type: string): StaffNotificationCategory {
    return type === "BOOKED" || type === "PAID" ? "BOOKINGS" : "CHANGES";
}

/**
 * Maskowanie kwot: stan początkowy i czy odsłonięcie wraca do maski po czasie.
 * AUTO – jak dotąd (maska tylko w trybie stanowiska), ALWAYS_MASKED – maska wszędzie, VISIBLE – bez maski.
 */
export function privacyBehaviour(mode: PrivacyDefault, stationEnabled: boolean): { initiallyMasked: boolean; autoRemask: boolean } {
    if (mode === "ALWAYS_MASKED") return { initiallyMasked: true, autoRemask: true };
    if (mode === "VISIBLE") return { initiallyMasked: false, autoRemask: false };
    return { initiallyMasked: stationEnabled, autoRemask: stationEnabled };
}
