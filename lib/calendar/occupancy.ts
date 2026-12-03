/**
 * Przybliżone obłożenie dnia w widoku miesiąca: zarezerwowane minuty / (godziny otwarcia × liczba barberów).
 * null, gdy nie ma podstawy (dzień zamknięty, brak godzin otwarcia lub barberów).
 */
export function dayOccupancyPercent(input: {
    bookedMinutes: number;
    opening: { isOpen: boolean; openMinute: number; closeMinute: number } | undefined;
    barberCount: number;
}): number | null {
    const { opening, barberCount } = input;
    if (!opening || !opening.isOpen || barberCount <= 0) return null;
    const span = opening.closeMinute - opening.openMinute;
    if (span <= 0 || span >= 1440) return null;
    return Math.min(100, Math.round((input.bookedMinutes / (span * barberCount)) * 100));
}
