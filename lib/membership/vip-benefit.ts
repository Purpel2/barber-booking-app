export type VipBenefitType = "FULL_SERVICE" | "REFRESH_SERVICE";

export interface VipLine {
    id: string;
    name: string;
    price: number;
    isAddon: boolean;
    isVipRefresh: boolean;
    vipExcluded?: boolean;
}

export type VipServiceMode = "FULL" | "REFRESH" | "NONE";

/** Tryb usługi w pakiecie VIP: pełna wizyta, odświeżenie albo usługa nieobjęta pakietem. */
export function vipModeOf(s: { isVipRefresh: boolean; vipExcluded: boolean }): VipServiceMode {
    if (s.vipExcluded) return "NONE";
    return s.isVipRefresh ? "REFRESH" : "FULL";
}

export interface VipBalanceLite {
    fullServicesRemaining: number;
    refreshServicesRemaining: number;
}

/**
 * Która pozycja wizyty jest „wizytą bazową” pokrywaną z pakietu (bez sprawdzania salda):
 * najdroższa usługa główna → inaczej odświeżenie → inaczej najdroższa pozycja. Wspólne dla panelu i rezerwacji online.
 */
export function pickCoveredLine<T extends Pick<VipLine, "price" | "isAddon" | "isVipRefresh" | "vipExcluded">>(lines: T[]): T | null {
    const desc = (a: T, b: T) => b.price - a.price;
    const eligible = lines.filter((l) => !l.vipExcluded);
    return (
        eligible.filter((l) => !l.isAddon && !l.isVipRefresh).sort(desc)[0] ??
        eligible.filter((l) => l.isVipRefresh).sort(desc)[0] ??
        (lines.some((l) => !l.isAddon) ? undefined : [...eligible].sort(desc)[0]) ??
        null
    );
}

export type VipCoverage =
    | { ok: true; type: VipBenefitType; line: VipLine; fallbackToFull: boolean; overLimit: boolean }
    | { ok: false; error: string; reason: "EMPTY" | "EXCLUDED" | "LIMIT" };

/**
 * Pierwsza pozycja do pokrycia: usługa główna → pełna wizyta; samo odświeżenie → odświeżenie (bez odświeżeń: pełna wizyta).
 * `allowOverLimit` (personel z uprawnieniem, z powodem w audycie): po wyczerpaniu limitu rozlicza mimo to – typ wg usługi.
 */
export function pickVipCoverage(lines: VipLine[], balance: VipBalanceLite, options: { allowOverLimit?: boolean } = {}): VipCoverage {
    if (lines.length === 0) return { ok: false, error: "Wizyta nie ma usług.", reason: "EMPTY" };
    const line = pickCoveredLine(lines);
    if (!line) return { ok: false, error: "Wybrane usługi nie są objęte pakietem VIP.", reason: "EXCLUDED" };
    const isRefreshOnly = line.isVipRefresh;
    if (!isRefreshOnly) {
        if (balance.fullServicesRemaining > 0) return { ok: true, type: "FULL_SERVICE", line, fallbackToFull: false, overLimit: false };
        if (options.allowOverLimit) return { ok: true, type: "FULL_SERVICE", line, fallbackToFull: false, overLimit: true };
        return { ok: false, error: "Wizyty z pakietu na ten miesiąc są już wykorzystane.", reason: "LIMIT" };
    }
    if (balance.refreshServicesRemaining > 0) return { ok: true, type: "REFRESH_SERVICE", line, fallbackToFull: false, overLimit: false };
    if (balance.fullServicesRemaining > 0) return { ok: true, type: "FULL_SERVICE", line, fallbackToFull: true, overLimit: false };
    if (options.allowOverLimit) return { ok: true, type: "REFRESH_SERVICE", line, fallbackToFull: false, overLimit: true };
    return { ok: false, error: "Wizyty i odświeżenia z pakietu na ten miesiąc są już wykorzystane.", reason: "LIMIT" };
}

/** Walidacja powodu przekroczenia limitu VIP: krótki, ale konkretny (zapisywany w dzienniku). */
export function validateOverLimitReason(raw: string | null | undefined): { reason: string } | { error: string } {
    const reason = (raw ?? "").trim().replace(/\s+/g, " ");
    if (reason.length < 5) return { error: "Podaj powód (min. 5 znaków), np. decyzja właściciela, reklamacja." };
    if (reason.length > 200) return { error: "Powód może mieć maks. 200 znaków." };
    return { reason };
}

export const VIP_BENEFIT_LABEL: Record<VipBenefitType, string> = { FULL_SERVICE: "Darmowa wizyta", REFRESH_SERVICE: "Odświeżenie" };

/**
 * Czy usługa jest teraz do wykorzystania z pakietu klienta i z której puli (podgląd w cenniku).
 * Dodatki i usługi nieobjęte pakietem zwracają null; odświeżenie bez puli odświeżeń spada na pulę wizyt.
 * @param service - Flagi usługi.
 * @param balance - Pozostałe wizyty i odświeżenia.
 */
export function vipCoverageForService(
    service: { isAddon: boolean; isVipRefresh: boolean; vipExcluded: boolean },
    balance: VipBalanceLite
): VipBenefitType | null {
    if (service.isAddon || service.vipExcluded) return null;
    if (service.isVipRefresh) {
        if (balance.refreshServicesRemaining > 0) return "REFRESH_SERVICE";
        return balance.fullServicesRemaining > 0 ? "FULL_SERVICE" : null;
    }
    return balance.fullServicesRemaining > 0 ? "FULL_SERVICE" : null;
}
