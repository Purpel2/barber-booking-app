import type { OpeningHour } from "./opening-hours-shared";

const SHORT = ["", "Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Zwięzły opis godzin otwarcia: kolejne dni o tych samych godzinach są łączone,
 * np. [„Pon – Pt”, „09:00 – 20:00”], [„Sob”, „08:00 – 16:00”], [„Nd”, null = nieczynne].
 */
export function summarizeOpeningHours(hours: OpeningHour[]): { days: string; hours: string | null }[] {
    const sorted = [...hours].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    const sig = (h: OpeningHour) => (h.isOpen ? `${h.openMinute}-${h.closeMinute}` : "closed");
    const groups: { from: number; to: number; h: OpeningHour }[] = [];
    for (const h of sorted) {
        const last = groups[groups.length - 1];
        if (last && sig(last.h) === sig(h) && last.to === h.dayOfWeek - 1) last.to = h.dayOfWeek;
        else groups.push({ from: h.dayOfWeek, to: h.dayOfWeek, h });
    }
    return groups.map((g) => ({
        days: g.from === g.to ? SHORT[g.from] : `${SHORT[g.from]} – ${SHORT[g.to]}`,
        hours: g.h.isOpen ? `${hhmm(g.h.openMinute)} – ${hhmm(g.h.closeMinute)}` : null,
    }));
}

/** Czy salon jest teraz otwarty (czas Warszawy). */
export function isOpenAt(hours: OpeningHour[], now: Date = new Date()): boolean {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Warsaw", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(now);
    const wd = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
    const iso = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(wd) + 1;
    const minute = (Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24) * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    const day = hours.find((h) => h.dayOfWeek === iso);
    return Boolean(day?.isOpen && minute >= day.openMinute && minute < day.closeMinute);
}

/** Link „Otwórz w Google Maps”: zapisany w ustawieniach albo wyszukiwanie po adresie. */
export function mapsLinks(address: string, savedUrl?: string | null): { openUrl: string; embedUrl: string } {
    const q = encodeURIComponent(address);
    const valid = savedUrl && /^https:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)/.test(savedUrl);
    return {
        openUrl: valid ? savedUrl! : `https://www.google.com/maps/search/?api=1&query=${q}`,
        embedUrl: `https://maps.google.com/maps?q=${q}&z=16&output=embed`,
    };
}
