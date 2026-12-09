import { format as dateFnsFormat, formatDistanceToNow, isValid, parseISO } from "date-fns";
import { pl } from "date-fns/locale";

/**
 * Normalizes any numeric or decimal-like input into a JavaScript number.
 * Supports numbers, strings with dot or comma, and Prisma Decimal instances.
 */
export function parseAmount(
    amount: number | string | { toNumber?: () => number; toString?: () => string } | null | undefined
): number {
    if (amount === null || amount === undefined) return 0;
    if (typeof amount === "number") return isNaN(amount) ? 0 : amount;
    if (typeof amount === "object") {
        if (typeof amount.toNumber === "function") {
            const val = amount.toNumber();
            return isNaN(val) ? 0 : val;
        }
        if (typeof amount.toString === "function") {
            const parsed = parseFloat(amount.toString().replace(",", "."));
            return isNaN(parsed) ? 0 : parsed;
        }
    }
    if (typeof amount === "string") {
        const cleaned = amount.trim().replace(/\s/g, "").replace(",", ".");
        const parsed = parseFloat(cleaned);
        return isNaN(parsed) ? 0 : parsed;
    }
    return 0;
}

export interface FormatPLNOptions {
    hideCurrency?: boolean;
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
    signDisplay?: "auto" | "always" | "never" | "exceptZero";
}

/**
 * Formats an amount into standard Polish currency format, e.g. "12,50\u00A0zł".
 * Always uses a non-breaking space (\u00A0) before the currency symbol to prevent line wrap.
 */
export function formatPLN(
    amount: number | string | { toNumber?: () => number; toString?: () => string } | null | undefined,
    options?: FormatPLNOptions
): string {
    const val = parseAmount(amount);
    const minFrac = options?.minimumFractionDigits ?? 2;
    const maxFrac = options?.maximumFractionDigits ?? 2;

    const formatted = new Intl.NumberFormat("pl-PL", {
        minimumFractionDigits: minFrac,
        maximumFractionDigits: maxFrac,
        signDisplay: options?.signDisplay ?? "auto",
    }).format(val);

    if (options?.hideCurrency) {
        return formatted;
    }

    return `${formatted}\u00A0zł`;
}

function parseDateInput(date: Date | string | number | null | undefined): Date | null {
    if (!date) return null;
    if (date instanceof Date) {
        return isValid(date) ? date : null;
    }
    if (typeof date === "number") {
        const d = new Date(date);
        return isValid(d) ? d : null;
    }
    if (typeof date === "string") {
        const parsedIso = parseISO(date);
        if (isValid(parsedIso)) return parsedIso;
        const d = new Date(date);
        return isValid(d) ? d : null;
    }
    return null;
}

/**
 * Formats a date using the Polish locale.
 * Default pattern: "d MMMM yyyy" (e.g. "27 października 2026").
 */
export function formatDate(
    date: Date | string | number | null | undefined,
    pattern: string = "d MMMM yyyy"
): string {
    const parsed = parseDateInput(date);
    if (!parsed) return "-";
    return dateFnsFormat(parsed, pattern, { locale: pl });
}

/**
 * Formats time in "HH:mm" (24-hour) standard.
 */
export function formatTime(
    date: Date | string | number | null | undefined,
    pattern: string = "HH:mm"
): string {
    const parsed = parseDateInput(date);
    if (!parsed) return "--:--";
    return dateFnsFormat(parsed, pattern, { locale: pl });
}

/**
 * Formats full date and time, default: "dd.MM.yyyy, HH:mm" (e.g. "27.10.2026, 14:30").
 */
export function formatDateTime(
    date: Date | string | number | null | undefined,
    pattern: string = "dd.MM.yyyy, HH:mm"
): string {
    const parsed = parseDateInput(date);
    if (!parsed) return "-";
    return dateFnsFormat(parsed, pattern, { locale: pl });
}

/**
 * Formats relative time in Polish (e.g. "5 minut temu", "za 2 dni").
 */
export function formatRelative(
    date: Date | string | number | null | undefined
): string {
    const parsed = parseDateInput(date);
    if (!parsed) return "-";
    return formatDistanceToNow(parsed, {
        addSuffix: true,
        locale: pl,
    });
}

/**
 * Polska odmiana rzeczownika po liczebniku.
 * @param n - Liczba.
 * @param one - Forma dla 1 (np. „wizyta”).
 * @param few - Forma dla 2–4, 22–24… (np. „wizyty”).
 * @param many - Forma dla pozostałych (np. „wizyt”).
 */
export function pluralPl(n: number, one: string, few: string, many: string): string {
    const abs = Math.abs(n);
    if (abs === 1) return one;
    const lastTwo = abs % 100;
    const last = abs % 10;
    if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
    return many;
}
