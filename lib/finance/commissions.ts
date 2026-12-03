export const DEFAULT_SERVICE_RATE = 40;
export const DEFAULT_PRODUCT_RATE = 10;

export interface CommissionRate {
    effectiveFrom: Date;
    servicePercent: number;
    productPercent: number;
}

export interface CommissionTxItem {
    isProduct: boolean;
    totalPrice: number;
}

export interface CommissionTx {
    id: string;
    number: string;
    createdAt: Date;
    type: "APPOINTMENT" | "PRODUCT_SALE" | "MEMBERSHIP" | "REFUND" | "TIP";
    totalAmount: number;
    tipAmount: number;
    items: CommissionTxItem[];
    refundOf?: { type: CommissionTx["type"]; totalAmount: number; tipAmount: number; items: CommissionTxItem[] } | null;
}

export interface CommissionLine {
    transactionId: string;
    number: string;
    createdAt: Date;
    type: CommissionTx["type"];
    serviceBase: number;
    productBase: number;
    tip: number;
    servicePercent: number;
    productPercent: number;
    serviceCommission: number;
    productCommission: number;
}

export interface CommissionSummary {
    lines: CommissionLine[];
    serviceRevenue: number;
    productRevenue: number;
    refundsDeducted: number;
    tipsTotal: number;
    serviceCommission: number;
    productCommission: number;
    netCommission: number;
    totalPayout: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Stawka obowiązująca w chwili `at` (najnowsza z effectiveFrom ≤ at). */
export function rateAt(rates: CommissionRate[], at: Date): { servicePercent: number; productPercent: number } {
    const r = [...rates].filter((x) => x.effectiveFrom.getTime() <= at.getTime()).sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0];
    return r ? { servicePercent: r.servicePercent, productPercent: r.productPercent } : { servicePercent: DEFAULT_SERVICE_RATE, productPercent: DEFAULT_PRODUCT_RATE };
}

/** Podział kwoty netto (bez napiwku) na usługi i produkty wg pozycji. */
export function splitNet(tx: { type: CommissionTx["type"]; totalAmount: number; tipAmount: number; items: CommissionTxItem[] }): { service: number; product: number } {
    const net = r2(tx.totalAmount - tx.tipAmount);
    if (tx.type === "MEMBERSHIP" || tx.type === "TIP") return { service: 0, product: 0 };
    const products = tx.items.filter((i) => i.isProduct).reduce((a, i) => a + i.totalPrice, 0);
    const services = tx.items.filter((i) => !i.isProduct).reduce((a, i) => a + i.totalPrice, 0);
    const sum = products + services;
    if (sum <= 0) return tx.type === "PRODUCT_SALE" ? { service: 0, product: net } : { service: net, product: 0 };
    const product = r2(net * (products / sum));
    return { service: r2(net - product), product };
}

/** Prowizja barbera z transakcji: usługi i produkty według stawek z dnia transakcji, napiwki osobno, zwroty odejmowane. */
export function computeBarberCommission(transactions: CommissionTx[], rates: CommissionRate[]): CommissionSummary {
    const lines: CommissionLine[] = [];
    let refundsDeducted = 0;
    for (const tx of transactions) {
        if (tx.type === "MEMBERSHIP") continue;
        let serviceBase = 0;
        let productBase = 0;
        let tip = 0;
        if (tx.type === "REFUND") {
            const orig = tx.refundOf;
            const amount = Math.abs(tx.totalAmount);
            if (orig && orig.type !== "MEMBERSHIP") {
                const o = splitNet(orig);
                const base = o.service + o.product;
                const share = base > 0 ? Math.min(1, amount / base) : 0;
                serviceBase = -r2(o.service * share);
                productBase = -r2(o.product * share);
            } else if (!orig) {
                serviceBase = -amount;
            }
            refundsDeducted += -(serviceBase + productBase);
        } else {
            const split = splitNet(tx);
            serviceBase = split.service;
            productBase = split.product;
            tip = tx.tipAmount;
        }
        if (serviceBase === 0 && productBase === 0 && tip === 0) continue;
        const rate = rateAt(rates, tx.createdAt);
        lines.push({
            transactionId: tx.id,
            number: tx.number,
            createdAt: tx.createdAt,
            type: tx.type,
            serviceBase,
            productBase,
            tip,
            servicePercent: rate.servicePercent,
            productPercent: rate.productPercent,
            serviceCommission: r2((serviceBase * rate.servicePercent) / 100),
            productCommission: r2((productBase * rate.productPercent) / 100),
        });
    }
    const sum = (f: (l: CommissionLine) => number) => r2(lines.reduce((a, l) => a + f(l), 0));
    const serviceCommission = sum((l) => l.serviceCommission);
    const productCommission = sum((l) => l.productCommission);
    const tipsTotal = sum((l) => l.tip);
    const netCommission = r2(serviceCommission + productCommission);
    return {
        lines,
        serviceRevenue: sum((l) => l.serviceBase),
        productRevenue: sum((l) => l.productBase),
        refundsDeducted: r2(refundsDeducted),
        tipsTotal,
        serviceCommission,
        productCommission,
        netCommission,
        totalPayout: r2(netCommission + tipsTotal),
    };
}
