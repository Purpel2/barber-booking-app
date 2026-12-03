export type VipBenefitType = "FULL_SERVICE" | "REFRESH_SERVICE";

export interface VipLine {
    id: string;
    name: string;
    price: number;
    isAddon: boolean;
    isVipRefresh: boolean;
}

export interface VipBalanceLite {
    fullServicesRemaining: number;
    refreshServicesRemaining: number;
}

/**
 * Która pozycja wizyty jest „wizytą bazową” pokrywaną z pakietu (bez sprawdzania salda):
 * najdroższa usługa główna → inaczej odświeżenie → inaczej najdroższa pozycja. Wspólne dla panelu i rezerwacji online.
 */
export function pickCoveredLine<T extends Pick<VipLine, "price" | "isAddon" | "isVipRefresh">>(lines: T[]): T | null {
    const desc = (a: T, b: T) => b.price - a.price;
    return (
        lines.filter((l) => !l.isAddon && !l.isVipRefresh).sort(desc)[0] ??
        lines.filter((l) => l.isVipRefresh).sort(desc)[0] ??
        [...lines].sort(desc)[0] ??
        null
    );
}

export type VipCoverage =
    | { ok: true; type: VipBenefitType; line: VipLine; fallbackToFull: boolean; overLimit: boolean }
    | { ok: false; error: string; reason: "EMPTY" | "LIMIT" };

/**
 * Pierwsza pozycja do pokrycia: usługa główna → pełna wizyta; samo odświeżenie → odświeżenie (bez odświeżeń: pełna wizyta).
 * `allowOverLimit` (personel z uprawnieniem, z powodem w audycie): po wyczerpaniu limitu rozlicza mimo to — typ wg usługi.
 */
export function pickVipCoverage(lines: VipLine[], balance: VipBalanceLite, options: { allowOverLimit?: boolean } = {}): VipCoverage {
    const line = pickCoveredLine(lines);
    if (!line) return { ok: false, error: "Wizyta nie ma usług.", reason: "EMPTY" };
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
