import { prisma } from "@/lib/prisma";
import { DEFAULT_OPENING_HOURS, closedDay, normalizeOpeningHours, type OpeningHour } from "./opening-hours-shared";

export * from "./opening-hours-shared";

/** Brak skonfigurowanych godzin = brak dodatkowej granicy (zachowanie sprzed Pakietu 4). */
const UNRESTRICTED: OpeningHour[] = DEFAULT_OPENING_HOURS.map((d) => ({ ...d, isOpen: true, openMinute: 0, closeMinute: 1440 }));

/**
 * Godziny otwarcia dla silników (grafik, dostępność, kalendarz).
 * Pusta tabela / błąd odczytu → bez ograniczeń, żeby awaria konfiguracji nie zamknęła salonu.
 */
export async function getSalonOpeningHours(): Promise<OpeningHour[]> {
    try {
        const rows = await prisma.salonOpeningHour.findMany();
        if (!rows || rows.length === 0) return UNRESTRICTED;
        return UNRESTRICTED.map((u) => rows.find((r) => r.dayOfWeek === u.dayOfWeek) ?? closedDay(u.dayOfWeek));
    } catch {
        return UNRESTRICTED;
    }
}

/** Godziny do edycji w Ustawieniach: brak wierszy → propozycja domyślna (Pn–Pt 9–20, weekend zamknięty). */
export async function getSalonOpeningHoursForEditor(): Promise<OpeningHour[]> {
    try {
        return normalizeOpeningHours(await prisma.salonOpeningHour.findMany());
    } catch {
        return normalizeOpeningHours([]);
    }
}

/**
 * Godziny dla stron publicznych: wyłącznie zapisane w bazie (brak konfiguracji → [] i strona nie pokazuje godzin,
 * zamiast wymyślać je z wartości domyślnych).
 */
export async function getPublicOpeningHours(): Promise<OpeningHour[]> {
    try {
        const rows = await prisma.salonOpeningHour.findMany();
        return rows.length === 0 ? [] : normalizeOpeningHours(rows);
    } catch {
        return [];
    }
}
