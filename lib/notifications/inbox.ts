export type NotificationKind =
    | "APPOINTMENT"
    | "CANCELLATION"
    | "SUBSCRIPTION"
    | "PROMOTION"
    | "ANNOUNCEMENT"
    | "PAYMENT"
    | "WAITLIST"
    | "WARNING"
    | "MESSAGE"
    | "SCHEDULE_CHANGE";

const VISIT_KINDS: readonly NotificationKind[] = ["APPOINTMENT", "CANCELLATION", "PAYMENT", "WAITLIST", "WARNING", "SCHEDULE_CHANGE"];
export type InboxTab = "ALL" | "VISITS" | "VIP" | "SALON";

export const INBOX_TABS: { id: InboxTab; label: string }[] = [
    { id: "ALL", label: "Wszystkie" },
    { id: "VISITS", label: "Wizyty" },
    { id: "VIP", label: "Klub VIP" },
    { id: "SALON", label: "Od salonu" },
];

/** Zakładka skrzynki dla typu powiadomienia (Wizyty, Klub VIP, Od salonu). */
export function inboxTabOf(type: NotificationKind): Exclude<InboxTab, "ALL"> {
    if (VISIT_KINDS.includes(type)) return "VISITS";
    if (type === "SUBSCRIPTION") return "VIP";
    return "SALON";
}

/** Tekst akcji przy powiadomieniu z linkiem. */
export function actionLabelFor(type: NotificationKind, linkUrl: string | null): string {
    if (linkUrl?.startsWith("/wizyta/")) return "Wybierz termin lub zwrot";
    if (linkUrl?.includes("tab=zgloszenia")) return "Otwórz zgłoszenie";
    if (type === "WAITLIST") return "Zarezerwuj termin";
    if (VISIT_KINDS.includes(type)) return "Moje wizyty";
    if (type === "MESSAGE") return "Otwórz wiadomość";
    if (type === "SUBSCRIPTION") return "Mój pakiet";
    if (type === "PROMOTION") return "Zobacz ofertę";
    return "Szczegóły";
}

const DAY_MS = 86_400_000;
const warsawDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(d);

export type DayBucket = "TODAY" | "YESTERDAY" | "WEEK" | "OLDER";
export const DAY_BUCKET_LABEL: Record<DayBucket, string> = { TODAY: "Dziś", YESTERDAY: "Wczoraj", WEEK: "Ostatnie 7 dni", OLDER: "Starsze" };

/** Grupa dnia powiadomienia: dziś, wczoraj, ostatni tydzień albo starsze. */
export function dayBucket(date: Date, now: Date): DayBucket {
    const d = warsawDay(date);
    if (d === warsawDay(now)) return "TODAY";
    if (d === warsawDay(new Date(now.getTime() - DAY_MS))) return "YESTERDAY";
    return now.getTime() - date.getTime() < 7 * DAY_MS ? "WEEK" : "OLDER";
}

/** Grupy dni w kolejności (puste pominięte), elementy w kolejności wejścia. */
export function groupByDay<T extends { createdAt: Date | string }>(items: T[], now: Date): { bucket: DayBucket; items: T[] }[] {
    const order: DayBucket[] = ["TODAY", "YESTERDAY", "WEEK", "OLDER"];
    const map = new Map<DayBucket, T[]>();
    for (const it of items) {
        const b = dayBucket(new Date(it.createdAt), now);
        map.set(b, [...(map.get(b) ?? []), it]);
    }
    return order.filter((b) => map.has(b)).map((b) => ({ bucket: b, items: map.get(b)! }));
}

/** Czas względny powiadomienia, np. „5 min temu”, „wczoraj 14:30”. */
export function relativeTime(date: Date, now: Date): string {
    const mins = Math.floor((now.getTime() - date.getTime()) / 60_000);
    if (mins < 1) return "przed chwilą";
    if (mins < 60) return `${mins} min temu`;
    const hours = Math.floor(mins / 60);
    if (hours < 24 && dayBucket(date, now) === "TODAY") return `${hours} godz. temu`;
    const time = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).format(date);
    const bucket = dayBucket(date, now);
    if (bucket === "TODAY") return time;
    if (bucket === "YESTERDAY") return `wczoraj, ${time}`;
    return new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "short" }).format(date);
}

/** Licznik w kropce dzwonka: 1–9, potem „9+”. */
export function badgeCount(n: number): string | null {
    if (n <= 0) return null;
    return n > 9 ? "9+" : String(n);
}
