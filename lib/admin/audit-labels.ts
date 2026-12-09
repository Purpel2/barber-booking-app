const ACTION_LABELS: Record<string, string> = {
    APPOINTMENT_CANCELLED_CONFLICT: "Odwołano wizytę z powodu kolizji grafiku",
    APPOINTMENT_CHECKOUT_COMPLETED: "Rozliczono wizytę",
    APPOINTMENT_MANUAL_CREATED: "Dodano wizytę ręcznie",
    APPOINTMENT_NOTE_UPDATED: "Zmieniono notatkę wizyty",
    APPOINTMENT_NO_SHOW_RECORDED: "Oznaczono nieobecność klienta",
    APPOINTMENT_RESCHEDULED: "Przełożono wizytę",
    APPOINTMENT_STATUS_IN_PROGRESS: "Rozpoczęto wizytę",
    APPOINTMENT_STATUS_COMPLETED: "Zakończono wizytę",
    APPOINTMENT_STATUS_CANCELLED: "Anulowano wizytę",
    APPOINTMENT_STATUS_CONFIRMED: "Przywrócono wizytę (potwierdzona)",
    APPOINTMENT_STATUS_NO_SHOW: "Oznaczono nieobecność klienta",
    BARBER_BREAKS_UPDATE: "Zmieniono przerwy barbera",
    BARBER_PROFILE_UPDATED: "Zmieniono profil barbera",
    BARBER_QUICK_BREAK: "Barber wziął szybką przerwę",
    BARBER_RUNNING_LATE: "Zgłoszono opóźnienie barbera",
    BARBER_SERVICES_UPDATED: "Zmieniono usługi barbera",
    BARBER_SERVICE_OVERRIDE_CREATED: "Ustawiono cenę/czas usługi barbera",
    BARBER_SERVICE_OVERRIDE_REMOVED: "Usunięto indywidualną cenę/czas usługi",
    BROADCAST_SENT: "Wysłano komunikat",
    CAMPAIGN_SENT: "Wysłano kampanię",
    CANCEL_AND_REFUND: "Anulowano wizytę ze zwrotem",
    CASH_SHIFT_CLOSED: "Zamknięto zmianę kasową",
    CLIENT_MESSAGE_SENT: "Wysłano wiadomość do klienta",
    CLIENT_NO_SHOW_BYPASS_TOGGLED: "Zmieniono status klienta zaufanego",
    CLIENT_RESTRICTION_ADDED: "Dodano wykluczenie barbera dla klienta",
    CLIENT_RESTRICTION_REMOVED: "Usunięto wykluczenie barbera dla klienta",
    COMMISSION_RATE_UPDATED: "Zmieniono stawki prowizji",
    CONTACT_INQUIRY_ANSWERED: "Odpowiedziano na wiadomość",
    CONTACT_INQUIRY_ARCHIVED: "Zarchiwizowano wiadomość",
    CONTACT_INQUIRY_NEW: "Przywrócono wiadomość do nowych",
    CREATE_TIME_SLOT_BLOCK: "Dodano blokadę w kalendarzu",
    DELETE_TIME_SLOT_BLOCK: "Usunięto blokadę w kalendarzu",
    DATA_EXPORTED: "Wyeksportowano dane",
    FAQ_ITEM_CREATED: "Dodano pytanie FAQ",
    FAQ_ITEM_DELETED: "Usunięto pytanie FAQ",
    FAQ_ITEM_UPDATED: "Zmieniono pytanie FAQ",
    FAQ_REORDERED: "Zmieniono kolejność FAQ",
    GDPR_ANONYMIZATION: "Zanonimizowano konto (RODO)",
    GDPR_DATA_EXPORT: "Wydano dane klienta (RODO)",
    MARKETING_CONSENT_UPDATED: "Zmieniono zgody marketingowe",
    MEMBERSHIP_PLAN_CREATED: "Dodano pakiet Klubu VIP",
    MEMBERSHIP_PLAN_DELETED: "Usunięto pakiet Klubu VIP",
    MEMBERSHIP_PLAN_UPDATED: "Zmieniono pakiet Klubu VIP",
    VIP_POPULAR_BADGE_UPDATED: "Zmieniono etykietę „Najczęściej wybierany”",
    LATE_TIP_ADDED: "Dodano napiwek po rozliczeniu",
    CHECKOUT_CORRECTION_REQUESTED: "Zgłoszono korektę rozliczenia",
    NO_SHOW_BATCH_EXPIRED: "Wygaszono przedawnione ostrzeżenia (automatycznie)",
    NO_SHOW_STRIKE_ADDED: "Dodano ostrzeżenie ręcznie",
    NO_SHOW_STRIKE_REMOVED: "Usunięto ostrzeżenie ręcznie",
    NO_SHOW_STRIKES_CLEARED: "Wyczyszczono ostrzeżenia",
    NO_SHOW_EXPIRED: "Wygaszono przedawnione ostrzeżenia",
    OPENING_HOURS_UPDATED: "Zmieniono godziny otwarcia",
    PROMOTION_CREATED: "Dodano promocję",
    PROMOTION_UPDATED: "Zmieniono promocję",
    PORTFOLIO_UPLOADED: "Barber dodał zdjęcie do portfolio",
    PORTFOLIO_PUBLISHED: "Opublikowano zdjęcie w portfolio",
    PORTFOLIO_UNPUBLISHED: "Wycofano zdjęcie z portfolio",
    PORTFOLIO_DELETED: "Usunięto zdjęcie z portfolio",
    STAFF_SETTINGS_UPDATED: "Zmieniono ustawienia stanowiska",
    RESERVATION_SERVICES_CHANGED: "Zmieniono usługi wizyty",
    ABUSE_HISTORY_RESTORED: "Przywrócono ostrzeżenia z usuniętego konta (ten sam telefon)",
    PROMOTION_DELETED: "Usunięto promocję",
    REVIEW_APPROVED: "Zatwierdzono opinię",
    REVIEW_DELETED: "Usunięto opinię",
    REVIEW_PROMPT_SETTINGS_UPDATED: "Zmieniono prośby o opinię",
    REVIEW_REJECTED: "Ukryto opinię",
    REVIEW_REPLY_UPDATED: "Odpowiedziano na opinię",
    REVIEW_REPLY_DELETED: "Usunięto odpowiedź na opinię",
    REVIEW_REPLY_TEMPLATE_CREATED: "Dodano formułkę odpowiedzi",
    REVIEW_REPLY_TEMPLATE_UPDATED: "Zmieniono formułkę odpowiedzi",
    REVIEW_REPLY_TEMPLATE_DELETED: "Usunięto formułkę odpowiedzi",
    SALON_SETTINGS_UPDATED: "Zmieniono ustawienia salonu",
    LEGAL_DOCUMENT_UPDATED: "Podmieniono dokument prawny",
    LEGAL_DOCUMENT_RESET: "Przywrócono domyślny dokument prawny",
    SCHEDULE_EXCEPTION_ABSENCE: "Dodano nieobecność w grafiku",
    SCHEDULE_EXCEPTION_HOURS: "Zmieniono godziny dnia w grafiku",
    SCHEDULE_EXCEPTION_BREAK: "Dodano przerwę w grafiku",
    SCHEDULE_EXCEPTION_CLIENT_NOTIFIED: "Powiadomiono klienta o zmianie grafiku",
    SCHEDULE_EXCEPTION_DELETED: "Usunięto wyjątek w grafiku",
    SCHEDULE_WEEK_COPIED: "Skopiowano tydzień grafiku",
    TIME_OFF_APPROVED: "Zaakceptowano wniosek urlopowy",
    TIME_OFF_CANCELLED: "Wycofano wniosek urlopowy",
    TIME_OFF_REJECTED: "Odrzucono wniosek urlopowy",
    TIME_OFF_REQUESTED: "Złożono wniosek urlopowy",
    SEGMENT_DELETED: "Usunięto segment odbiorców",
    SEGMENT_SAVED: "Zapisano segment odbiorców",
    SERVICE_IMAGE_UPLOADED: "Zmieniono zdjęcie usługi",
    SERVICE_PERFORMERS_UPDATED: "Zmieniono barberów usługi",
    TRANSACTION_REFUND: "Zarejestrowano zwrot",
    UPDATE_CLIENT_PREFERENCES: "Zmieniono preferencje klienta",
    UPDATE_SERVICE: "Zmieniono usługę",
    USER_ACCESS_UPDATED: "Zmieniono uprawnienia pracownika",
    USER_ACCOUNT_TYPE_CHANGED: "Zmieniono typ konta",
    USER_MERGE: "Scalono konta klientów",
    VIP_BENEFIT_REVERTED: "Cofnięto wykorzystanie korzyści VIP",
    VIP_BENEFIT_USED: "Wykorzystano korzyść VIP",
    VIP_BENEFIT_OVER_LIMIT: "Rozliczono z pakietu VIP ponad limit",
    SCHEDULE_MONTH_PLAN_SAVED: "Zapisano grafik miesiąca",
    SCHEDULE_SHIFT_TEMPLATE_CREATED: "Dodano szablon zmiany",
    SCHEDULE_SHIFT_TEMPLATE_UPDATED: "Zmieniono szablon zmiany",
    SCHEDULE_SHIFT_TEMPLATE_ARCHIVED: "Zarchiwizowano szablon zmiany",
    APPOINTMENT_RESCHEDULED_BY_OFFER: "Klient zmienił termin po zmianie grafiku",
    APPOINTMENT_CANCELLED_BY_OFFER: "Klient odwołał wizytę po zmianie grafiku",
    REASSIGN: "Przeniesiono wizytę do innego barbera",
    KEEP_AS_IS: "Pozostawiono wizytę bez zmian",
};

const ENTITY_LABELS: Record<string, string> = {
    Barber: "Barber",
    BarberCommissionRate: "Stawka prowizji",
    BarberSchedule: "Grafik",
    BarberServiceOverride: "Cena barbera",
    CashShiftClose: "Zmiana kasowa",
    ClientBarberRestriction: "Wykluczenie barbera",
    ContactInquiry: "Wiadomość",
    Export: "Eksport",
    MembershipPlan: "Pakiet VIP",
    NotificationCampaign: "Kampania",
    Promotion: "Promocja",
    PublicFaqItem: "FAQ",
    Reservation: "Wizyta",
    Review: "Opinia",
    SalonSettings: "Ustawienia",
    ScheduleException: "Wyjątek w grafiku",
    Segment: "Segment",
    Service: "Usługa",
    SubscriptionUsage: "Korzyść VIP",
    TimeOffRequest: "Wniosek urlopowy",
    TimeSlotBlock: "Blokada",
    Transaction: "Transakcja",
    User: "Konto",
    UserSubscription: "Subskrypcja VIP",
    StaffRole: "Rola",
};

/** "SOME_NEW_CODE" → "Some new code" dla kodów spoza słownika (nowe akcje nie psują widoku). */
function fallbackLabel(code: string): string {
    const s = code.replace(/_/g, " ").toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Etykieta akcji dziennika zdarzeń po polsku. */
export function auditActionLabel(action: string): string {
    return ACTION_LABELS[action] ?? fallbackLabel(action);
}

/** Etykieta typu obiektu dziennika zdarzeń po polsku. */
export function auditEntityLabel(entity: string): string {
    return ENTITY_LABELS[entity] ?? entity;
}

/** Wszystkie znane akcje (filtr w UI), posortowane po etykiecie. */
export const AUDIT_ACTION_OPTIONS = Object.entries(ACTION_LABELS)
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "pl"));

export type AuditTone = "danger" | "warning" | "success" | "neutral";

/** Kolor wpisu dziennika według akcji: usunięcia i zwroty, zmiany dostępu i ustawień, utworzenia, pozostałe. */
export function auditActionTone(action: string): AuditTone {
    if (/DELETE|REFUND|ANONYM|REMOVED|NO_SHOW|ARCHIVED|REJECTED|CANCEL/.test(action)) return "danger";
    if (/ACCESS|ACCOUNT_TYPE|COMMISSION|SETTINGS|OPENING_HOURS|EXPORT|MERGE/.test(action)) return "warning";
    if (/CREATED|COMPLETED|APPROVED|RECEIVED|SENT|ANSWERED/.test(action)) return "success";
    return "neutral";
}

/** Link do widoku panelu dla obiektu wpisu (null, gdy obiekt nie ma własnego widoku). */
export function auditEntityHref(entity: string, entityId: string | null | undefined): string | null {
    const id = entityId ? encodeURIComponent(entityId) : "";
    switch (entity) {
        case "User":
            return id ? `/admin/users/${id}` : "/admin/users";
        case "Transaction":
            return id ? `/admin/transactions?preset=last30&search=${id}` : "/admin/transactions";
        case "Reservation":
            return "/admin/reservations";
        case "TimeSlotBlock":
            return "/admin/calendar";
        case "TimeOffRequest":
            return "/admin/staff?tab=timeoff";
        case "Service":
        case "BarberServiceOverride":
            return "/admin/services";
        case "Promotion":
            return "/admin/services/promotions";
        case "Barber":
        case "BarberSchedule":
        case "ScheduleException":
        case "BarberCommissionRate":
            return "/admin/staff";
        case "StaffRole":
            return "/admin/staff/roles";
        case "MembershipPlan":
        case "UserSubscription":
        case "SubscriptionUsage":
            return "/admin/membership";
        case "SalonSettings":
            return "/admin/settings";
        case "Review":
        case "PublicFaqItem":
            return "/admin/cms";
        case "ContactInquiry":
        case "NotificationCampaign":
        case "Segment":
            return "/admin/communications";
        case "CashShiftClose":
            return "/admin/reports?tab=cash-drawer";
        default:
            return null;
    }
}
