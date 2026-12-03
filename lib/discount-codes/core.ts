export type DiscountCodeType = "PERCENTAGE" | "FIXED_AMOUNT";
export type DiscountCodeKindValue = "GENERAL" | "PERSONAL";

export const CODE_PATTERN = /^[A-Z0-9-]{4,32}$/;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Kod rabatowy w postaci kanonicznej (wielkie litery, bez spacji). */
export function normalizeDiscountCode(raw: string): string {
    return raw.trim().toUpperCase().replace(/\s+/g, "");
}

/** Czy kod ma dozwolony format. */
export function isValidCodeFormat(code: string): boolean {
    return CODE_PATTERN.test(code);
}

/** Losowy kod, np. „FC-7KQ2-M9XP”. `prefix` (opcjonalny) — litery/cyfry z panelu, np. ROCZNICA. */
export function generateDiscountCode(prefix = "", length = 8, random: (n: number) => Uint32Array = randomValues): string {
    const values = random(length);
    let body = "";
    for (let i = 0; i < length; i++) body += ALPHABET[values[i] % ALPHABET.length];
    const grouped = body.match(/.{1,4}/g)?.join("-") ?? body;
    const p = normalizeDiscountCode(prefix).replace(/[^A-Z0-9]/g, "").slice(0, 12);
    return p ? `${p}-${grouped}` : `FC-${grouped}`;
}

function randomValues(n: number): Uint32Array {
    const arr = new Uint32Array(n);
    globalThis.crypto.getRandomValues(arr);
    return arr;
}

export interface DiscountCodeRule {
    kind: DiscountCodeKindValue;
    userId: string | null;
    discountType: DiscountCodeType;
    value: number;
    maxUses: number | null;
    perUserLimit: number;
    validFrom: Date | null;
    validUntil: Date | null;
    isActive: boolean;
}

export const CODE_NOT_FOUND = "Nieprawidłowy kod rabatowy.";

/**
 * Czy klient może użyć kodu teraz. `usedTotal` / `usedByUser` — użycia w nieanulowanych wizytach.
 */
export function evaluateDiscountCode(
    rule: DiscountCodeRule | null,
    ctx: { userId: string; now: Date; usedTotal: number; usedByUser: number }
): { ok: true } | { ok: false; error: string } {
    if (!rule) return { ok: false, error: CODE_NOT_FOUND };
    if (rule.kind === "PERSONAL" && rule.userId !== ctx.userId) return { ok: false, error: CODE_NOT_FOUND };
    if (!rule.isActive) return { ok: false, error: "Ten kod jest nieaktywny." };
    if (rule.validFrom && ctx.now < rule.validFrom) return { ok: false, error: "Ten kod nie jest jeszcze aktywny." };
    if (rule.validUntil && ctx.now > rule.validUntil) return { ok: false, error: "Ten kod wygasł." };
    if (rule.maxUses !== null && ctx.usedTotal >= rule.maxUses) return { ok: false, error: "Limit użyć tego kodu został wyczerpany." };
    if (ctx.usedByUser >= Math.max(1, rule.perUserLimit)) return { ok: false, error: "Ten kod został już przez Ciebie wykorzystany." };
    return { ok: true };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Kwota rabatu od sumy płatnych pozycji (procent albo kwota, nie więcej niż suma). */
export function discountAmountFor(base: number, type: DiscountCodeType, value: number): number {
    if (base <= 0 || value <= 0) return 0;
    const raw = type === "PERCENTAGE" ? (base * Math.min(100, value)) / 100 : value;
    return round2(Math.min(base, raw));
}

/**
 * Rozkład rabatu na pozycje (proporcjonalnie do ceny, reszta groszy na najdroższą).
 * Rabat trafia do `discountAmount` pozycji, więc cofnięcie VIP i raporty liczą się jak przy promocji.
 */
export function distributeDiscount<T extends { finalPrice: number; discountAmount: number }>(lines: T[], amount: number): T[] {
    const paid = lines.map((l, i) => ({ i, price: l.finalPrice })).filter((x) => x.price > 0);
    const base = paid.reduce((a, x) => a + x.price, 0);
    if (amount <= 0 || base <= 0) return lines;
    const total = Math.min(amount, base);
    const cuts = new Map<number, number>();
    let assigned = 0;
    for (const x of paid) {
        const cut = Math.floor(((x.price / base) * total) * 100) / 100;
        cuts.set(x.i, cut);
        assigned += cut;
    }
    const top = paid.reduce((a, b) => (b.price > a.price ? b : a));
    cuts.set(top.i, round2((cuts.get(top.i) ?? 0) + round2(total - assigned)));
    return lines.map((l, i) => {
        const cut = Math.min(l.finalPrice, cuts.get(i) ?? 0);
        return cut > 0 ? { ...l, finalPrice: round2(l.finalPrice - cut), discountAmount: round2(l.discountAmount + cut) } : l;
    });
}

/** Opis rabatu, np. „−10%” albo „−20,00 zł”. */
export function describeDiscount(type: DiscountCodeType, value: number): string {
    return type === "PERCENTAGE" ? `−${value}%` : `−${value.toFixed(2).replace(".", ",")} zł`;
}

/** Walidacja formularza panelu. */
export function validateDiscountCodeInput(input: {
    code: string;
    discountType: DiscountCodeType;
    value: number;
    maxUses: number | null;
    perUserLimit: number;
    validFrom: Date | null;
    validUntil: Date | null;
    kind: DiscountCodeKindValue;
    userId: string | null;
}): string | null {
    if (!isValidCodeFormat(input.code)) return "Kod: 4–32 znaki, litery, cyfry i myślnik.";
    if (!Number.isFinite(input.value) || input.value <= 0) return "Wartość rabatu musi być większa od zera.";
    if (input.discountType === "PERCENTAGE" && input.value > 100) return "Rabat procentowy: maksymalnie 100%.";
    if (input.discountType === "FIXED_AMOUNT" && input.value > 10_000) return "Rabat kwotowy: maksymalnie 10 000 zł.";
    if (input.maxUses !== null && (!Number.isInteger(input.maxUses) || input.maxUses < 1)) return "Limit użyć: liczba całkowita od 1 (puste = bez limitu).";
    if (!Number.isInteger(input.perUserLimit) || input.perUserLimit < 1 || input.perUserLimit > 100) return "Limit na klienta: od 1 do 100.";
    if (input.validFrom && input.validUntil && input.validUntil <= input.validFrom) return "Data końca musi być po dacie początku.";
    if (input.kind === "PERSONAL" && !input.userId) return "Kod dedykowany musi mieć przypisanego klienta.";
    return null;
}

export type DiscountCodeStatus = "ACTIVE" | "INACTIVE" | "SCHEDULED" | "EXPIRED" | "EXHAUSTED";

export const DISCOUNT_STATUS_LABEL: Record<DiscountCodeStatus, string> = {
    ACTIVE: "Aktywny",
    INACTIVE: "Wyłączony",
    SCHEDULED: "Zaplanowany",
    EXPIRED: "Wygasł",
    EXHAUSTED: "Wyczerpany",
};

/** Status do listy w panelu (kolejność: wyłączony → wygasły → wyczerpany → zaplanowany → aktywny). */
export function discountCodeStatus(
    c: { isActive: boolean; validFrom: string | Date | null; validUntil: string | Date | null; maxUses: number | null; usedCount: number },
    now = new Date()
): DiscountCodeStatus {
    if (!c.isActive) return "INACTIVE";
    if (c.validUntil && new Date(c.validUntil) < now) return "EXPIRED";
    if (c.maxUses !== null && c.usedCount >= c.maxUses) return "EXHAUSTED";
    if (c.validFrom && new Date(c.validFrom) > now) return "SCHEDULED";
    return "ACTIVE";
}

/** Komunikat kodu w panelu (recepcja mówi o kliencie, nie do klienta). */
export function codeMessageForStaff(message: string): string {
    return message.replace("przez Ciebie", "przez tego klienta");
}
