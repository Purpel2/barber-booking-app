export type LedgerType = "APPOINTMENT" | "PRODUCT_SALE" | "MEMBERSHIP" | "REFUND" | "TIP";

export interface RevenueSplit {
    service: number;
    product: number;
    membership: number;
    tip: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
export const EMPTY_SPLIT: RevenueSplit = { service: 0, product: 0, membership: 0, tip: 0 };

/** Dawna „dopłata” będąca wyłącznie napiwkiem (sprzed typu TIP) — rozpoznawana po kształcie. */
export function isLegacyTipOnly(tx: { type: LedgerType; totalAmount: number; tipAmount: number; itemsCount: number }): boolean {
    return tx.type === "PRODUCT_SALE" && tx.itemsCount === 0 && tx.tipAmount > 0 && Math.abs(tx.totalAmount - tx.tipAmount) < 0.005;
}

/**
 * Podział jednej transakcji sprzedaży (nie zwrotu) na kategorie. Napiwek zawsze osobno — także ten zawarty
 * w rachunku wizyty (APPOINTMENT z tipAmount).
 */
export function splitSaleRevenue(tx: { type: LedgerType; totalAmount: number; tipAmount: number; productItemsTotal: number; itemsCount: number }): RevenueSplit {
    const amount = tx.totalAmount;
    if (tx.type === "MEMBERSHIP") return { ...EMPTY_SPLIT, membership: r2(amount) };
    if (tx.type === "TIP" || isLegacyTipOnly(tx)) return { ...EMPTY_SPLIT, tip: r2(amount) };
    const tip = Math.min(Math.max(0, tx.tipAmount), Math.max(0, amount));
    if (tx.type === "PRODUCT_SALE") return { ...EMPTY_SPLIT, product: r2(amount - tip), tip: r2(tip) };
    const product = Math.min(Math.max(0, tx.productItemsTotal), Math.max(0, amount - tip));
    return { service: r2(amount - tip - product), product: r2(product), membership: 0, tip: r2(tip) };
}

/** Zwrot (kwota ujemna) obciąża kategorię transakcji pierwotnej. */
export function splitRefund(amount: number, originalType: LedgerType | null | undefined): RevenueSplit {
    const neg = -Math.abs(amount);
    switch (originalType) {
        case "MEMBERSHIP":
            return { ...EMPTY_SPLIT, membership: r2(neg) };
        case "PRODUCT_SALE":
            return { ...EMPTY_SPLIT, product: r2(neg) };
        case "TIP":
            return { ...EMPTY_SPLIT, tip: r2(neg) };
        default:
            return { ...EMPTY_SPLIT, service: r2(neg) };
    }
}

/** Suma dwóch podziałów przychodu (usługi, produkty, Klub VIP, napiwki). */
export function addSplit(a: RevenueSplit, b: RevenueSplit): RevenueSplit {
    return { service: r2(a.service + b.service), product: r2(a.product + b.product), membership: r2(a.membership + b.membership), tip: r2(a.tip + b.tip) };
}

export interface TipSource {
    barberId: string | null;
    barberName?: string | null;
    type: LedgerType;
    totalAmount: number;
    tipAmount: number;
    itemsCount: number;
    payments: { method: string; amount: number }[];
    paymentType?: string | null;
    paymentMethod?: string | null;
}

export interface BarberTips {
    barberId: string;
    barberName: string;
    total: number;
    cash: number;
}

/** Kwota napiwku w transakcji (transakcja TIP: cała kwota; wizyta: tipAmount). */
export function tipOf(tx: Pick<TipSource, "type" | "totalAmount" | "tipAmount" | "itemsCount">): number {
    if (tx.type === "REFUND" || tx.type === "MEMBERSHIP") return 0;
    if (tx.type === "TIP" || isLegacyTipOnly(tx)) return r2(tx.totalAmount);
    return r2(Math.max(0, tx.tipAmount));
}

/** Część napiwku zapłacona gotówką — proporcjonalnie do udziału gotówki w płatności. */
export function cashShareOfTip(tx: TipSource): number {
    const tip = tipOf(tx);
    if (tip <= 0 || tx.paymentMethod === "ONLINE" || tx.totalAmount <= 0) return 0;
    if (tx.payments.length === 0) return tx.paymentType === "CASH" || !tx.paymentType ? tip : 0;
    const cash = tx.payments.filter((p) => p.method === "CASH").reduce((a, p) => a + p.amount, 0);
    return r2(tip * Math.min(1, Math.max(0, cash / tx.totalAmount)));
}

/** Napiwki z podziałem na barbera (malejąco). Transakcje bez barbera trafiają do „Salon”. */
export function tipsByBarber(transactions: TipSource[]): BarberTips[] {
    const map = new Map<string, BarberTips>();
    for (const tx of transactions) {
        const total = tipOf(tx);
        if (total <= 0) continue;
        const key = tx.barberId ?? "SALON";
        const row = map.get(key) ?? { barberId: key, barberName: tx.barberName ?? (tx.barberId ? "Barber" : "Salon"), total: 0, cash: 0 };
        row.total = r2(row.total + total);
        row.cash = r2(row.cash + cashShareOfTip(tx));
        map.set(key, row);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
}
