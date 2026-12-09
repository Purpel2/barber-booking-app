import { formatDate, pluralPl } from "@/lib/format";
import type { VipCoverage } from "./vip-benefit";

/** Saldo pakietu pokazywane klientowi (cennik i rezerwacja). */
export interface VipBalanceSummary {
    planName: string;
    fullRemaining: number;
    refreshRemaining: number;
    refreshTotal: number;
    /** Koniec bieżącego okresu (ISO); od następnego dnia pula się odnawia. */
    until: string;
}

/** Tekst paska Klubu VIP: pozostałe wizyty i odświeżenia w bieżącym okresie albo informacja o wyczerpanej puli. */
export function vipBalanceText(vip: VipBalanceSummary): string {
    const until = vip.until ? formatDate(vip.until, "d MMMM") : "";
    const parts = [`${vip.fullRemaining} ${pluralPl(vip.fullRemaining, "wizyta", "wizyty", "wizyt")}`];
    if (vip.refreshTotal > 0) parts.push(`${vip.refreshRemaining} ${pluralPl(vip.refreshRemaining, "odświeżenie", "odświeżenia", "odświeżeń")}`);
    if (vip.fullRemaining === 0 && vip.refreshRemaining === 0) {
        return until ? `Pula na ten okres wykorzystana. Nowa od ${until}.` : "Pula na ten okres wykorzystana.";
    }
    return `${pluralPl(vip.fullRemaining, "Została", "Zostały", "Zostało")} Ci ${parts.join(" i ")}${until ? ` do ${until}` : ""}.`;
}

/**
 * Opis rozliczenia wizyty z pakietu w kreatorze rezerwacji: z której puli i co zostaje płatne.
 * @param coverage - Wynik `pickVipCoverage` dla wybranych usług.
 * @param mainCount - Liczba wybranych usług głównych (bez dodatków).
 * @returns Zdania dla klienta, od najważniejszego.
 */
export function vipBookingNotes(coverage: VipCoverage, mainCount: number): string[] {
    if (!coverage.ok) {
        return [coverage.reason === "EXCLUDED" ? "Wybrane usługi nie są objęte pakietem VIP." : "Pula pakietu na ten okres jest wykorzystana."];
    }
    const notes = [
        coverage.type === "REFRESH_SERVICE"
            ? "Zużyje 1 odświeżenie z pakietu."
            : coverage.fallbackToFull
              ? "Odświeżenia na ten okres się skończyły, więc zużyje 1 pełną wizytę z pakietu."
              : "Zużyje 1 wizytę z pakietu.",
    ];
    if (mainCount > 1) notes.push(`Pakiet pokrywa jedną usługę główną: „${coverage.line.name}”. Pozostałe usługi są płatne według cennika.`);
    else notes.push("Dodatki są płatne według cennika.");
    return notes;
}
