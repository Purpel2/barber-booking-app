export const DEFAULT_SERVICE_RATE = 40;

export interface CommissionRate {
    effectiveFrom: Date;
    servicePercent: number;
}

export interface CommissionTx {
    id: string;
    number: string;
    createdAt: Date;
    type: "APPOINTMENT" | "MEMBERSHIP" | "REFUND" | "TIP";
    totalAmount: number;
    tipAmount: number;
    refundOf?: { type: CommissionTx["type"]; totalAmount: number; tipAmount: number } | null;
}

export interface CommissionLine {
    transactionId: string;
    number: string;
    createdAt: Date;
    type: CommissionTx["type"];
    serviceBase: number;
    tip: number;
    servicePercent: number;
    serviceCommission: number;
}

export interface CommissionSummary {
    lines: CommissionLine[];
    serviceRevenue: number;
    refundsDeducted: number;
    tipsTotal: number;
    serviceCommission: number;
    netCommission: number;
    totalPayout: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Stawka obowiązująca w chwili `at` (najnowsza z effectiveFrom ≤ at). */
export function rateAt(rates: CommissionRate[], at: Date): { servicePercent: number } {
    const r = [...rates].filter((x) => x.effectiveFrom.getTime() <= at.getTime()).sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0];
    return { servicePercent: r ? r.servicePercent : DEFAULT_SERVICE_RATE };
}

/** Kwota usług netto (bez napiwku); Klub VIP i napiwki nie są podstawą prowizji. */
export function serviceNet(tx: { type: CommissionTx["type"]; totalAmount: number; tipAmount: number }): number {
    if (tx.type === "MEMBERSHIP" || tx.type === "TIP") return 0;
    return r2(tx.totalAmount - tx.tipAmount);
}

/** Prowizja barbera z transakcji: usługi według stawki z dnia transakcji, napiwki osobno, zwroty odejmowane. */
export function computeBarberCommission(transactions: CommissionTx[], rates: CommissionRate[]): CommissionSummary {
    const lines: CommissionLine[] = [];
    let refundsDeducted = 0;
    for (const tx of transactions) {
        if (tx.type === "MEMBERSHIP") continue;
        let serviceBase = 0;
        let tip = 0;
        if (tx.type === "REFUND") {
            const orig = tx.refundOf;
            const amount = Math.abs(tx.totalAmount);
            if (orig && orig.type !== "MEMBERSHIP") {
                const base = serviceNet(orig);
                const share = base > 0 ? Math.min(1, amount / base) : 0;
                serviceBase = -r2(base * share);
            } else if (!orig) {
                serviceBase = -amount;
            }
            refundsDeducted += -serviceBase;
        } else {
            serviceBase = serviceNet(tx);
            tip = tx.tipAmount;
        }
        if (serviceBase === 0 && tip === 0) continue;
        const rate = rateAt(rates, tx.createdAt);
        lines.push({
            transactionId: tx.id,
            number: tx.number,
            createdAt: tx.createdAt,
            type: tx.type,
            serviceBase,
            tip,
            servicePercent: rate.servicePercent,
            serviceCommission: r2((serviceBase * rate.servicePercent) / 100),
        });
    }
    const sum = (f: (l: CommissionLine) => number) => r2(lines.reduce((a, l) => a + f(l), 0));
    const serviceCommission = sum((l) => l.serviceCommission);
    const tipsTotal = sum((l) => l.tip);
    return {
        lines,
        serviceRevenue: sum((l) => l.serviceBase),
        refundsDeducted: r2(refundsDeducted),
        tipsTotal,
        serviceCommission,
        netCommission: serviceCommission,
        totalPayout: r2(serviceCommission + tipsTotal),
    };
}
