"use server";

import { splitRefund, splitSaleRevenue, tipsByBarber, type BarberTips, type RevenueSplit } from "@/lib/finance/tips";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { revalidatePath } from "next/cache";
import { roundMoney, sumPaymentsByMethod } from "@/lib/finance/ledger";
import { getCashShiftSnapshot } from "@/lib/finance/cash-drawer";
import { toWarsawDayKey } from "@/lib/db/locks";
import { warsawRangeBounds } from "@/lib/admin/warsaw-range";
import { resolveLedgerRange } from "@/lib/finance/ledger-range";
import { computeBarberCommission, type CommissionLine } from "@/lib/finance/commissions";
import { COMMISSION_TX_SELECT, toCommissionTx, type LedgerTxForCommission } from "@/lib/finance/commission-ledger";
import { computeBarberRetention, type BarberRetention } from "@/lib/admin/retention-metrics";

export interface FinancialOverviewReport {
    period: {
        startDate: string;
        endDate: string;
        preset: string;
    };
    totalRevenue: number;
    servicesRevenue: number;
    productsRevenue: number;
    membershipRevenue: number;
    paymentBreakdown: {
        cash: number;
        card: number;
        blik: number;
        online: number;
    };
    transactionsCount: number;
    completedAppointmentsCount: number;
    totalTips: number;
    tipsByBarber: BarberTips[];
    averageOrderValue: number;
    dailyTrend: {
        date: string;
        total: number;
        services: number;
        products: number;
        count: number;
    }[];
}

export interface CashDrawerStatus {
    lastClose: {
        id: string;
        closedAt: string;
        closedByName: string;
        openingCash: number;
        actualCash: number;
        difference: number;
        notes?: string | null;
    } | null;
    currentShift: {
        openingCash: number;
        cashRevenueSinceClose: number;
        cashTransactionsCount: number;
        expectedCashInDrawer: number;
        shiftStartedAt: string;
    };
}

export interface CashShiftCloseItem {
    id: string;
    closedAt: string;
    closedByUserId: string;
    closedByName: string;
    openingCash: number;
    expectedCash: number;
    actualCash: number;
    difference: number;
    notes?: string | null;
}

export interface BarberCommissionItem {
    barberId: string;
    barberName: string;
    barberImageUrl?: string | null;
    appointmentsCount: number;
    serviceRevenue: number;
    productRevenue: number;
    serviceCommissionPercent: number;
    productCommissionPercent: number;
    serviceCommissionAmount: number;
    productCommissionAmount: number;
    tipsTotal: number;
    refundsDeducted: number;
    netCommission: number;
    totalPayout: number;
}

export type ReportPreset = "today" | "week" | "month" | "year" | "custom";
export interface ReportFilters {
    startDate?: string;
    endDate?: string;
    preset?: ReportPreset;
}

/** Zakres raportu w dobach strefy Europe/Warsaw (sprzedaż 23:00–00:59 trafia do właściwego dnia). */
function resolveDateRange(filters?: ReportFilters) {
    const todayKey = toWarsawDayKey(new Date());
    const preset = filters?.preset || "month";
    const range =
        preset === "year"
            ? { fromKey: `${todayKey.slice(0, 4)}-01-01`, toKey: todayKey }
            : resolveLedgerRange({ preset, from: filters?.startDate, to: filters?.endDate }, todayKey);
    const { start, end } = warsawRangeBounds(range.fromKey, range.toKey);
    return { startDate: start, endExclusive: end, fromKey: range.fromKey, toKey: range.toKey, preset };
}

/**
 * Pobiera całościowy raport finansowy: obrót, źródła przychodów, metody płatności i trend dzienny.
 */
export async function getFinancialOverviewReport(filters?: ReportFilters): Promise<FinancialOverviewReport> {
    await assertPermission("VIEW_FINANCES");

    const { startDate, endExclusive, fromKey, toKey, preset } = resolveDateRange(filters);

    const transactions = await prisma.transaction.findMany({
        where: {
            createdAt: {
                gte: startDate,
                lt: endExclusive,
            },
        },
        include: {
            items: true,
            payments: { select: { method: true, amount: true } },
            refundOf: { select: { type: true } },
            barber: { select: { name: true } },
        },
        orderBy: { createdAt: "asc" },
    });

    let totalRevenue = 0;
    let servicesRevenue = 0;
    let productsRevenue = 0;
    let membershipRevenue = 0;
    let totalTips = 0;

    let cash = 0;
    let card = 0;
    let blik = 0;
    let online = 0;

    const dailyMap = new Map<string, { total: number; services: number; products: number; count: number }>();

    let refundsTotal = 0;
    let salesCount = 0;

    for (const tx of transactions) {
        const amt = Number(tx.totalAmount);
        totalRevenue += amt;

        let split: RevenueSplit;
        if (tx.type === "REFUND") {
            refundsTotal += Math.abs(amt);
            split = splitRefund(amt, tx.refundOf?.type);
        } else {
            salesCount += 1;
            split = splitSaleRevenue({
                type: tx.type,
                totalAmount: amt,
                tipAmount: Number(tx.tipAmount || 0),
                productItemsTotal: tx.items.filter((i) => i.productId).reduce((a, i) => a + Number(i.totalPrice), 0),
                itemsCount: tx.items.length,
            });
        }
        servicesRevenue += split.service;
        productsRevenue += split.product;
        membershipRevenue += split.membership;
        totalTips += split.tip;

        if (tx.paymentMethod === "ONLINE") {
            online += amt;
        } else if (tx.payments.length > 0) {
            const byMethod = sumPaymentsByMethod(tx.payments);
            cash += byMethod.cash;
            card += byMethod.card;
            blik += byMethod.blik;
        } else if (tx.paymentType === "CARD") {
            card += amt;
        } else if (tx.paymentType === "BLIK") {
            blik += amt;
        } else {
            cash += amt;
        }

        const dayKey = toWarsawDayKey(tx.createdAt);
        const dayStat = dailyMap.get(dayKey) || { total: 0, services: 0, products: 0, count: 0 };
        dayStat.total += amt;
        if (tx.type !== "REFUND") dayStat.count += 1;
        dayStat.products += split.product;
        dayStat.services += split.service + split.tip + split.membership;
        dailyMap.set(dayKey, dayStat);
    }

    const completedAppointmentsCount = await prisma.reservation.count({
        where: {
            status: "COMPLETED",
            startTime: { gte: startDate, lt: endExclusive },
        },
    });

    const transactionsCount = salesCount;
    const averageOrderValue = transactionsCount > 0 ? roundMoney((totalRevenue + refundsTotal) / transactionsCount) : 0;

    const dailyTrend = Array.from(dailyMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, stats]) => ({
            date,
            total: Math.round(stats.total * 100) / 100,
            services: Math.round(stats.services * 100) / 100,
            products: Math.round(stats.products * 100) / 100,
            count: stats.count,
        }));

    return {
        period: {
            startDate: fromKey,
            endDate: toKey,
            preset,
        },
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        servicesRevenue: Math.round(servicesRevenue * 100) / 100,
        productsRevenue: Math.round(productsRevenue * 100) / 100,
        membershipRevenue: Math.round(membershipRevenue * 100) / 100,
        paymentBreakdown: {
            cash: Math.round(cash * 100) / 100,
            card: Math.round(card * 100) / 100,
            blik: Math.round(blik * 100) / 100,
            online: Math.round(online * 100) / 100,
        },
        transactionsCount,
        completedAppointmentsCount,
        totalTips: Math.round(totalTips * 100) / 100,
        tipsByBarber: tipsByBarber(
            transactions.map((tx) => ({
                barberId: tx.barberId,
                barberName: tx.barber?.name ?? null,
                type: tx.type,
                totalAmount: Number(tx.totalAmount),
                tipAmount: Number(tx.tipAmount || 0),
                itemsCount: tx.items.length,
                payments: tx.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
                paymentType: tx.paymentType,
                paymentMethod: tx.paymentMethod,
            }))
        ),
        averageOrderValue,
        dailyTrend,
    };
}

/**
 * Stan kasetki od ostatniego zamknięcia zmiany (wpłaty i zwroty gotówkowe z linii TransactionPayment).
 */
export async function getCashDrawerStatus(): Promise<CashDrawerStatus> {
    await assertPermission("VIEW_FINANCES");

    const snapshot = await getCashShiftSnapshot();

    return {
        lastClose: snapshot.lastClose
            ? {
                id: snapshot.lastClose.id,
                closedAt: snapshot.lastClose.closedAt.toISOString(),
                closedByName: snapshot.lastClose.closedByName,
                openingCash: snapshot.lastClose.openingCash,
                actualCash: snapshot.lastClose.actualCash,
                difference: snapshot.lastClose.difference,
                notes: snapshot.lastClose.notes,
            }
            : null,
        currentShift: {
            openingCash: snapshot.openingCash,
            cashRevenueSinceClose: snapshot.cashCollected,
            cashTransactionsCount: snapshot.cashPaymentsCount,
            expectedCashInDrawer: snapshot.expectedCash,
            shiftStartedAt: snapshot.shiftStartedAt.toISOString(),
        },
    };
}

/**
 * Pobiera historię zamknięć kasetki kasowej.
 */
export async function getCashShiftHistory(limit: number = 20): Promise<CashShiftCloseItem[]> {
    await assertPermission("VIEW_FINANCES");

    const history = await prisma.cashShiftClose.findMany({
        orderBy: { closedAt: "desc" },
        take: limit,
        include: {
            closedByUser: {
                select: { fullName: true, email: true },
            },
        },
    });

    return history.map((h) => ({
        id: h.id,
        closedAt: h.closedAt.toISOString(),
        closedByUserId: h.closedByUserId,
        closedByName: h.closedByUser?.fullName || h.closedByUser?.email || "Manager",
        openingCash: Number(h.openingCash),
        expectedCash: Number(h.expectedCash),
        actualCash: Number(h.actualCash),
        difference: Number(h.difference),
        notes: h.notes,
    }));
}

/**
 * Prowizje barberów z księgi: rozliczone transakcje przypisane barberowi, zwroty odejmowane,
 * dopłaty przy fotelu do wizyt online liczone jako sprzedaż barbera. Obliczenia: lib/finance/commissions.ts.
 */
export async function getBarberCommissionsReport(filters?: ReportFilters): Promise<BarberCommissionItem[]> {
    await assertPermission("VIEW_FINANCES");

    const { startDate, endExclusive } = resolveDateRange(filters);

    const [barbers, transactions, completed] = await Promise.all([
        prisma.barber.findMany({
            where: { isActive: true },
            include: { commissionRates: { orderBy: { effectiveFrom: "desc" } } },
            orderBy: { name: "asc" },
        }),
        prisma.transaction.findMany({
            where: { barberId: { not: null }, createdAt: { gte: startDate, lt: endExclusive } },
            select: COMMISSION_TX_SELECT,
            orderBy: { createdAt: "asc" },
        }),
        prisma.reservation.groupBy({
            by: ["barberId"],
            where: { status: "COMPLETED", startTime: { gte: startDate, lt: endExclusive } },
            _count: { _all: true },
        }),
    ]);

    return barbers.map((b) => {
        const rates = b.commissionRates.map((r) => ({
            effectiveFrom: r.effectiveFrom,
            servicePercent: Number(r.serviceCommissionPercent),
            productPercent: Number(r.productCommissionPercent),
        }));
        const summary = computeBarberCommission(
            transactions.filter((t) => t.barberId === b.id).map((t) => toCommissionTx(t as LedgerTxForCommission)),
            rates
        );
        const current = rates[0];
        return {
            barberId: b.id,
            barberName: b.name,
            barberImageUrl: b.imageUrl,
            appointmentsCount: completed.find((c) => c.barberId === b.id)?._count._all ?? 0,
            serviceRevenue: summary.serviceRevenue,
            productRevenue: summary.productRevenue,
            serviceCommissionPercent: current?.servicePercent ?? 40,
            productCommissionPercent: current?.productPercent ?? 10,
            serviceCommissionAmount: summary.serviceCommission,
            productCommissionAmount: summary.productCommission,
            tipsTotal: summary.tipsTotal,
            refundsDeducted: summary.refundsDeducted,
            netCommission: summary.netCommission,
            totalPayout: summary.totalPayout,
        };
    });
}

export interface PayoutStatement {
    barber: { id: string; name: string };
    period: { fromKey: string; toKey: string };
    generatedAt: string;
    lines: (Omit<CommissionLine, "createdAt"> & { createdAt: string; dayKey: string })[];
    totals: {
        serviceRevenue: number;
        productRevenue: number;
        refundsDeducted: number;
        serviceCommission: number;
        productCommission: number;
        tipsTotal: number;
        netCommission: number;
        totalPayout: number;
    };
}

/** Zestawienie wypłaty barbera za okres: pozycje księgi z podstawą, stawką i prowizją. */
export async function getBarberPayoutStatementAction(barberId: string, filters?: ReportFilters): Promise<{ error?: string; statement?: PayoutStatement }> {
    await assertPermission("VIEW_FINANCES");
    const { startDate, endExclusive, fromKey, toKey } = resolveDateRange(filters);
    const barber = await prisma.barber.findUnique({
        where: { id: barberId },
        select: { id: true, name: true, commissionRates: { orderBy: { effectiveFrom: "desc" } } },
    });
    if (!barber) return { error: "Nie znaleziono barbera." };
    const transactions = await prisma.transaction.findMany({
        where: { barberId, createdAt: { gte: startDate, lt: endExclusive } },
        select: COMMISSION_TX_SELECT,
        orderBy: { createdAt: "asc" },
    });
    const summary = computeBarberCommission(
        transactions.map((t) => toCommissionTx(t as LedgerTxForCommission)),
        barber.commissionRates.map((r) => ({ effectiveFrom: r.effectiveFrom, servicePercent: Number(r.serviceCommissionPercent), productPercent: Number(r.productCommissionPercent) }))
    );
    const { lines, ...totals } = summary;
    return {
        statement: {
            barber: { id: barber.id, name: barber.name },
            period: { fromKey, toKey },
            generatedAt: new Date().toISOString(),
            lines: lines.map((l) => ({ ...l, createdAt: l.createdAt.toISOString(), dayKey: toWarsawDayKey(l.createdAt) })),
            totals,
        },
    };
}

export interface RetentionReportRow extends BarberRetention {
    barberName: string;
}

/** Retencja per barber: rebook, powrót w ciągu 6 tygodni, odsetek nieobecności. */
export async function getRetentionMetricsAction(filters?: ReportFilters): Promise<RetentionReportRow[]> {
    await assertPermission("VIEW_FINANCES");
    const { startDate, endExclusive } = resolveDateRange(filters);
    const [barbers, visits] = await Promise.all([
        prisma.barber.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.reservation.findMany({
            where: { startTime: { gte: startDate, lt: endExclusive }, status: { in: ["COMPLETED", "NO_SHOW"] } },
            select: { id: true, userId: true, barberId: true, startTime: true, endTime: true, createdAt: true, status: true },
        }),
    ]);
    const userIds = [...new Set(visits.filter((v) => v.status === "COMPLETED").map((v) => v.userId))];
    const followUps = userIds.length
        ? await prisma.reservation.findMany({
              where: { userId: { in: userIds }, startTime: { gte: startDate }, status: { notIn: ["CANCELLED"] } },
              select: { id: true, userId: true, barberId: true, startTime: true, endTime: true, createdAt: true, status: true },
          })
        : [];
    const metrics = computeBarberRetention(visits, followUps, new Date());
    return barbers.map((b) => {
        const m = metrics.find((x) => x.barberId === b.id);
        return {
            barberName: b.name,
            barberId: b.id,
            completed: m?.completed ?? 0,
            noShows: m?.noShows ?? 0,
            noShowRate: m?.noShowRate ?? null,
            rebooked: m?.rebooked ?? 0,
            rebookRate: m?.rebookRate ?? null,
            returnEligible: m?.returnEligible ?? 0,
            returned: m?.returned ?? 0,
            returnRate: m?.returnRate ?? null,
        };
    });
}

/**
 * Aktualizuje stawki prowizji dla danego fryzjera (BarberCommissionRate).
 */
export async function updateBarberCommissionRate(payload: {
    barberId: string;
    serviceCommissionPercent: number;
    productCommissionPercent?: number;
    notes?: string;
}) {
    const admin = await assertPermission("MANAGE_STAFF");

    if (payload.serviceCommissionPercent < 0 || payload.serviceCommissionPercent > 100) {
        return { error: "Prowizja z usług musi być w przedziale 0 - 100%." };
    }
    const productCommissionPercent = payload.productCommissionPercent ?? 0;
    if (productCommissionPercent < 0 || productCommissionPercent > 100) {
        return { error: "Prowizja z kosmetyków musi być w przedziale 0 - 100%." };
    }

    try {
        const newRate = await prisma.barberCommissionRate.create({
            data: {
                barberId: payload.barberId,
                serviceCommissionPercent: payload.serviceCommissionPercent,
                productCommissionPercent,
                notes: payload.notes?.trim() || null,
            },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "COMMISSION_RATE_UPDATED",
            entity: "BarberCommissionRate",
            entityId: newRate.id,
            newValues: {
                barberId: payload.barberId,
                serviceCommissionPercent: payload.serviceCommissionPercent,
                productCommissionPercent,
                notes: payload.notes,
            },
        });

        revalidatePath("/admin/reports");
        revalidatePath("/admin/staff");
        return { success: true, rateId: newRate.id };
    } catch (error) {
        console.error("Błąd podczas aktualizacji prowizji fryzjera:", error);
        return { error: "Wystąpił błąd podczas zapisywania stawek prowizji." };
    }
}
