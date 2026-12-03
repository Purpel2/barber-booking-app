const TZ = "Europe/Warsaw";
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, ...o });

const dateF = fmt({ day: "2-digit", month: "2-digit", year: "numeric" });
const longDateF = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeF = fmt({ hour: "2-digit", minute: "2-digit" });
const dateTimeF = fmt({ day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Data w formacie skróconym (strefa Europe/Warsaw). */
export const fmtDate = (iso: string) => dateF.format(new Date(iso));
/** Data w formacie długim (strefa Europe/Warsaw). */
export const fmtLongDate = (iso: string) => longDateF.format(new Date(iso));
/** Godzina HH:mm (strefa Europe/Warsaw). */
export const fmtTime = (iso: string) => timeF.format(new Date(iso));
/** Data z godziną (strefa Europe/Warsaw). */
export const fmtDateTime = (iso: string) => dateTimeF.format(new Date(iso));

export const RESERVATION_STATUS: Record<string, { label: string; tone: string }> = {
    CONFIRMED: { label: "Umówiona", tone: "bg-primary/10 text-primary border-primary/30" },
    COMPLETED: { label: "Zakończona", tone: "bg-success-bg text-success-fg border-success-border" },
    CANCELLED: { label: "Anulowana", tone: "bg-surface-container-high text-on-surface-variant border-surface-container-high" },
    NO_SHOW: { label: "Nieobecność", tone: "bg-danger-bg text-danger-fg border-danger-border" },
    PENDING: { label: "Oczekuje na płatność", tone: "bg-warning-bg text-warning-fg border-warning-border" },
};

export const PAYMENT_LABEL: Record<string, string> = {
    ONLINE: "Online",
    ON_SITE: "W salonie",
    CASH: "Gotówka",
    CARD: "Karta",
    BLIK: "BLIK",
    VOUCHER: "Voucher",
};

export const TRANSACTION_TYPE: Record<string, string> = {
    APPOINTMENT: "Wizyta",
    PRODUCT_SALE: "Dopłata / kosmetyki (archiwum)",
    TIP: "Napiwek",
    MEMBERSHIP: "Klub VIP",
    REFUND: "Zwrot",
};

export const card = "rounded-2xl border border-surface-container-high bg-surface-container p-4 sm:p-5 min-w-0";
export const btn =
    "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
export const field =
    "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";
