"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/has-permission";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import type { Prisma } from "@prisma/client";
import { getSubscriptionBenefitBalance, lockSubscriptionBalance } from "@/lib/membership/subscription-benefits";
import { pickVipCoverage, validateOverLimitReason, type VipBenefitType, type VipLine } from "@/lib/membership/vip-benefit";
import { notifyIfVipPoolExhausted } from "@/lib/membership/vip-notifications";

export interface VipVisitStatus {
    isVip: boolean;
    planName: string | null;
    fullUsed: number;
    fullTotal: number;
    refreshUsed: number;
    refreshTotal: number;
    applied: { type: VipBenefitType } | null;
    proposal: { type: VipBenefitType; serviceName: string; amount: number; fallbackToFull: boolean } | { error: string } | null;
    lockedReason: string | null;
    overLimit: { type: VipBenefitType; serviceName: string; amount: number } | null;
}

const OVER_LIMIT_PERMISSION = "ISSUE_REFUNDS" as const;

const EDITABLE = new Set(["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS"]);

async function loadVisit(reservationId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
    return db.reservation.findUnique({
        where: { id: reservationId },
        select: {
            id: true,
            userId: true,
            status: true,
            paymentMethod: true,
            paymentStatus: true,
            transaction: { select: { id: true, paymentMethod: true } },
            subscriptionUsage: { select: { id: true, benefitType: true } },
            services: {
                select: {
                    id: true,
                    priceAtBooking: true,
                    listPrice: true,
                    discountAmount: true,
                    service: { select: { name: true, isAddon: true, isVipRefresh: true, vipExcluded: true } },
                },
            },
        },
    });
}

type Visit = NonNullable<Awaited<ReturnType<typeof loadVisit>>>;

const toLines = (v: Visit): VipLine[] =>
    v.services.map((s) => ({ id: s.id, name: s.service.name, price: Number(s.priceAtBooking), isAddon: s.service.isAddon, isVipRefresh: s.service.isVipRefresh, vipExcluded: s.service.vipExcluded }));

function lockReason(v: Visit): string | null {
    if (!EDITABLE.has(v.status)) return "Wizyta jest zakończona lub odwołana.";
    if (v.paymentStatus === "PAID" && !(v.subscriptionUsage && v.paymentMethod === "ONLINE" && !v.transaction)) return "Wizyta jest już opłacona – pakietu nie można zastosować.";
    if (v.transaction) return v.transaction.paymentMethod === "ONLINE" ? "Wizyta opłacona online – pakietu nie można już zastosować." : "Wizyta jest już rozliczona w kasie.";
    return null;
}

/** Stan rozliczenia wizyty z pakietu VIP: saldo klienta, czy pakiet już zastosowano, propozycja i informacja o przekroczeniu limitu. */
export async function getVipVisitStatusAction(reservationId: string): Promise<VipVisitStatus | { error: string }> {
    const actor = await assertPermission("MANAGE_APPOINTMENTS");
    const visit = await loadVisit(reservationId);
    if (!visit) return { error: "Nie znaleziono wizyty." };
    const balance = await getSubscriptionBenefitBalance(visit.userId);
    const applied = visit.subscriptionUsage ? { type: visit.subscriptionUsage.benefitType as VipBenefitType } : null;
    const locked = lockReason(visit);
    let proposal: VipVisitStatus["proposal"] = null;
    let overLimit: VipVisitStatus["overLimit"] = null;
    if (balance.hasActiveSubscription && !applied) {
        const c = pickVipCoverage(toLines(visit), balance);
        proposal = c.ok ? { type: c.type, serviceName: c.line.name, amount: c.line.price, fallbackToFull: c.fallbackToFull } : { error: c.error };
        if (!c.ok && c.reason === "LIMIT" && hasPermission(actor, OVER_LIMIT_PERMISSION)) {
            const forced = pickVipCoverage(toLines(visit), balance, { allowOverLimit: true });
            if (forced.ok) overLimit = { type: forced.type, serviceName: forced.line.name, amount: forced.line.price };
        }
    }
    return {
        isVip: balance.hasActiveSubscription,
        planName: balance.planName ?? null,
        fullUsed: balance.fullServicesUsed,
        fullTotal: balance.fullServicesTotal,
        refreshUsed: balance.refreshServicesUsed,
        refreshTotal: balance.refreshServicesTotal,
        applied,
        proposal,
        overLimit,
        lockedReason: locked ?? (applied && visit.paymentMethod === "ONLINE" && visit.paymentStatus === "PAID" && !visit.transaction ? "Wizyta zarezerwowana online z pakietu – wejście wraca po odwołaniu wizyty." : null),
    };
}

/**
 * Rozlicza wizytę z pakietu VIP (wizyta lub odświeżenie) i zeruje cenę objętych usług.
 * Rozliczenie ponad limit wymaga uprawnienia do zwrotów i powodu zapisanego w dzienniku.
 */
export async function applyVipBenefitAction(
    reservationId: string,
    options: { overLimit?: boolean; reason?: string } = {}
): Promise<{ success?: boolean; error?: string; type?: VipBenefitType }> {
    const admin = await assertPermission("MANAGE_APPOINTMENTS");
    let overLimitReason: string | null = null;
    if (options.overLimit) {
        if (!hasPermission(admin, OVER_LIMIT_PERMISSION)) return { error: "Rozliczenie ponad limit wymaga uprawnienia kierownika (zwroty)." };
        const v = validateOverLimitReason(options.reason);
        if ("error" in v) return { error: v.error };
        overLimitReason = v.reason;
    }
    let clientId: string | null = null;
    try {
        const result = await prisma.$transaction(async (tx) => {
            const owner = await tx.reservation.findUnique({ where: { id: reservationId }, select: { userId: true } });
            if (!owner) return { error: "Nie znaleziono wizyty." };
            clientId = owner.userId;
            const pre = await getSubscriptionBenefitBalance(owner.userId, tx);
            if (!pre.hasActiveSubscription || !pre.subscriptionId) return { error: "Klient nie ma aktywnego pakietu VIP." };
            await lockSubscriptionBalance(tx, pre.subscriptionId);
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`vip_benefit:${reservationId}`}))`;

            const visit = await loadVisit(reservationId, tx);
            if (!visit) return { error: "Nie znaleziono wizyty." };
            const locked = lockReason(visit);
            if (locked) return { error: locked };
            if (visit.subscriptionUsage) return { error: "Ta wizyta jest już rozliczona z pakietu VIP." };
            const balance = await getSubscriptionBenefitBalance(visit.userId, tx);
            if (!balance.hasActiveSubscription || !balance.subscriptionId) return { error: "Klient nie ma aktywnego pakietu VIP." };
            const coverage = pickVipCoverage(toLines(visit), balance, { allowOverLimit: Boolean(overLimitReason) });
            if (!coverage.ok) return { error: coverage.error };

            await tx.reservationService.update({ where: { id: coverage.line.id }, data: { priceAtBooking: 0 } });
            const total = visit.services.reduce((a, s) => a + (s.id === coverage.line.id ? 0 : Number(s.priceAtBooking)), 0);
            await tx.reservation.update({ where: { id: reservationId }, data: { totalPrice: total } });
            const usage = await tx.subscriptionUsage.create({
                data: { subscriptionId: balance.subscriptionId, reservationId, benefitType: coverage.type },
            });
            await recordAuditLog({
                tx,
                userId: admin.id,
                action: coverage.overLimit ? "VIP_BENEFIT_OVER_LIMIT" : "VIP_BENEFIT_USED",
                entity: "SubscriptionUsage",
                entityId: usage.id,
                newValues: {
                    reservationId,
                    benefitType: coverage.type,
                    serviceName: coverage.line.name,
                    coveredAmount: coverage.line.price,
                    source: "ADMIN",
                    ...(coverage.overLimit ? { overLimit: true, fullUsed: balance.fullServicesUsed, fullTotal: balance.fullServicesTotal, refreshUsed: balance.refreshServicesUsed, refreshTotal: balance.refreshServicesTotal } : {}),
                },
                ...(overLimitReason && coverage.overLimit ? { reason: overLimitReason } : {}),
            });
            return { success: true, type: coverage.type };
        });
        if ("success" in result && result.success && clientId) await notifyIfVipPoolExhausted(clientId);
        return result;
    } finally {
        revalidatePath("/admin/calendar");
    }
}

/** Cofa rozliczenie wizyty z pakietu VIP i przywraca ceny usług. */
export async function revertVipBenefitAction(reservationId: string): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission("MANAGE_APPOINTMENTS");
    try {
        return await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`vip_benefit:${reservationId}`}))`;
            const visit = await loadVisit(reservationId, tx);
            if (!visit) return { error: "Nie znaleziono wizyty." };
            if (!visit.subscriptionUsage) return { error: "Wizyta nie jest rozliczona z pakietu VIP." };
            if (visit.paymentMethod === "ONLINE" && visit.paymentStatus === "PAID" && !visit.transaction) {
                return { error: "Wizyta zarezerwowana online z pakietu – wejście wraca po odwołaniu wizyty." };
            }
            const locked = lockReason(visit);
            if (locked) return { error: locked };
            let total = 0;
            for (const s of visit.services) {
                const price = Number(s.priceAtBooking);
                const restored = price === 0 && s.listPrice != null ? Math.max(0, Number(s.listPrice) - Number(s.discountAmount)) : price;
                if (restored !== price) await tx.reservationService.update({ where: { id: s.id }, data: { priceAtBooking: restored } });
                total += restored;
            }
            await tx.reservation.update({ where: { id: reservationId }, data: { totalPrice: total } });
            await tx.subscriptionUsage.deleteMany({ where: { reservationId } });
            await recordAuditLog({ tx, userId: admin.id, action: "VIP_BENEFIT_REVERTED", entity: "Reservation", entityId: reservationId, reason: "Cofnięto rozliczenie z pakietu VIP w panelu" });
            return { success: true };
        });
    } finally {
        revalidatePath("/admin/calendar");
    }
}
