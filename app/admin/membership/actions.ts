"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { assertFeatureEnabled } from "@/lib/settings/features";
import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { resolvePlanQuota } from "@/lib/membership/plan-quota";
import { usagePeriodStart } from "@/lib/membership/billing";
import { setCancelAtPeriodEnd, setSubscriptionPaused } from "@/lib/membership/subscription-ops";
import { vipModeOf, type VipServiceMode } from "@/lib/membership/vip-benefit";
import { notifyVipBonusVisit } from "@/lib/membership/vip-notifications";
import type { ServiceCategory } from "@prisma/client";

export interface AdminMembershipPlanItem {
    id: string;
    name: string;
    price: number;
    interval: string;
    features: string[];
    isActive: boolean;
    stripePriceId: string | null;
    activeSubscriptionsCount: number;
    totalSubscriptionsCount: number;
    createdAt: string;
    fullServicesCount: number;
    refreshServicesCount: number;
}

export interface PlanInput {
    name: string;
    price: number;
    features: string[];
    stripePriceId?: string | null;
    fullServicesCount?: number;
    refreshServicesCount?: number;
}

export interface SubscriberItem {
    subscriptionId: string;
    userId: string;
    fullName: string;
    email: string | null;
    planName: string;
    status: string;
    stripeStatus: string | null;
    renewsAt: string;
    cancelAtPeriodEnd: boolean;
    fullUsed: number;
    fullLimit: number;
    refreshUsed: number;
    refreshLimit: number;
    bonusVisits: number;
}

const PRICE_ID_RE = /^price_[A-Za-z0-9]+$/;

/** Dostęp do Klubu VIP (pakiety, subskrybenci, usługi w pakiecie): uprawnienie „Zarządzanie usługami” i włączony moduł. */
async function guard() {
    const admin = await assertPermission("MANAGE_SERVICES");
    await assertFeatureEnabled("vipClub");
    return admin;
}

function revalidateMembership() {
    revalidatePath("/admin/membership");
    revalidatePath("/membership");
}

async function quotaFor(plan: Parameters<typeof resolvePlanQuota>[0]) {
    return resolvePlanQuota(plan);
}

/** Pakiety z liczbą subskrypcji (aktywnych i łącznie – od tego zależy możliwość usunięcia). */
export async function getAdminMembershipPlans(): Promise<AdminMembershipPlanItem[]> {
    await guard();
    const now = new Date();
    const plans = await prisma.membershipPlan.findMany({
        include: {
            benefitQuotas: true,
            _count: { select: { subscriptions: true } },
            subscriptions: { where: { status: { in: ["ACTIVE", "PAUSED"] }, expiresAt: { gt: now } }, select: { id: true } },
        },
        orderBy: [{ price: "asc" }],
    });
    return Promise.all(
        plans.map(async (p) => {
            const q = await quotaFor(p);
            return {
                id: p.id,
                name: p.name,
                price: p.price,
                interval: p.interval,
                features: p.features,
                isActive: p.isActive,
                stripePriceId: p.stripePriceId,
                activeSubscriptionsCount: p.subscriptions.length,
                totalSubscriptionsCount: p._count.subscriptions,
                createdAt: p.createdAt.toISOString(),
                fullServicesCount: q.fullServicesCount,
                refreshServicesCount: q.refreshServicesCount,
            };
        })
    );
}

function validatePlan(data: PlanInput): string | null {
    if (!data.name.trim()) return "Nazwa pakietu jest wymagana.";
    if (!(data.price >= 1)) return "Cena musi wynosić co najmniej 1 zł.";
    if (data.stripePriceId && !PRICE_ID_RE.test(data.stripePriceId.trim())) {
        return "ID ceny Stripe zaczyna się od „price_” – skopiuj je z ceny cyklicznej produktu w Stripe.";
    }
    return null;
}

async function saveQuota(planId: string, data: PlanInput) {
    const values = {
        fullServicesCount: Math.max(0, Math.round(Number(data.fullServicesCount ?? 1))),
        refreshServicesCount: Math.max(0, Math.round(Number(data.refreshServicesCount ?? 0))),
    };
    await prisma.membershipBenefitQuota.upsert({
        where: { planId_serviceId: { planId, serviceId: "" } },
        create: { planId, serviceId: "", ...values },
        update: values,
    });
}

/** Nowy pakiet. Do sprzedaży online wymagany `stripePriceId`. */
export async function createMembershipPlan(data: PlanInput) {
    const admin = await guard();
    const invalid = validatePlan(data);
    if (invalid) return { error: invalid };
    const name = data.name.trim();
    if (await prisma.membershipPlan.findUnique({ where: { name } })) return { error: `Pakiet „${name}” już istnieje.` };

    const plan = await prisma.membershipPlan.create({
        data: {
            name,
            price: Math.round(data.price),
            interval: "msc",
            features: data.features.map((f) => f.trim()).filter(Boolean),
            isActive: true,
            stripePriceId: data.stripePriceId?.trim() || null,
        },
    });
    await saveQuota(plan.id, data);
    await recordAuditLog({ userId: admin.id, action: "MEMBERSHIP_PLAN_CREATED", entity: "MembershipPlan", entityId: plan.id, newValues: data });
    revalidateMembership();
    return { success: true, planId: plan.id };
}

/** Edycja pakietu. Zmiana ceny dotyczy tylko kwoty prezentowanej – kwotę pobiera cena Stripe. */
export async function updateMembershipPlan(id: string, data: PlanInput) {
    const admin = await guard();
    const invalid = validatePlan(data);
    if (invalid) return { error: invalid };
    await prisma.membershipPlan.update({
        where: { id },
        data: {
            name: data.name.trim(),
            price: Math.round(data.price),
            features: data.features.map((f) => f.trim()).filter(Boolean),
            stripePriceId: data.stripePriceId?.trim() || null,
        },
    });
    await saveQuota(id, data);
    await recordAuditLog({ userId: admin.id, action: "MEMBERSHIP_PLAN_UPDATED", entity: "MembershipPlan", entityId: id, newValues: data });
    revalidateMembership();
    return { success: true };
}

/** Archiwizacja / przywrócenie (ukrycie w sprzedaży). Istniejące subskrypcje działają dalej. */
export async function toggleMembershipPlanStatus(id: string) {
    const admin = await guard();
    const plan = await prisma.membershipPlan.findUnique({ where: { id }, select: { isActive: true } });
    if (!plan) return { error: "Nie znaleziono pakietu." };
    await prisma.membershipPlan.update({ where: { id }, data: { isActive: !plan.isActive } });
    await recordAuditLog({ userId: admin.id, action: plan.isActive ? "MEMBERSHIP_PLAN_ARCHIVED" : "MEMBERSHIP_PLAN_RESTORED", entity: "MembershipPlan", entityId: id });
    revalidateMembership();
    return { success: true, isActive: !plan.isActive };
}

/** Trwałe usunięcie tylko pakietu, który NIGDY nie miał subskrybentów. W pozostałych przypadkach – archiwizacja. */
export async function deleteMembershipPlan(id: string) {
    const admin = await guard();
    const count = await prisma.userSubscription.count({ where: { OR: [{ planId: id }, { pendingPlanId: id }] } });
    if (count > 0) {
        return { error: `Pakiet ma ${count} subskrypcji (aktywnych lub historycznych). Możesz go tylko zarchiwizować.` };
    }
    await prisma.$transaction([
        prisma.membershipBenefitQuota.deleteMany({ where: { planId: id } }),
        prisma.membershipPlan.delete({ where: { id } }),
    ]);
    await recordAuditLog({ userId: admin.id, action: "MEMBERSHIP_PLAN_DELETED", entity: "MembershipPlan", entityId: id });
    revalidateMembership();
    return { success: true, message: "Pakiet usunięty." };
}

/** Subskrybenci: aktywni i wstrzymani (główny widok Klubu VIP). */
export async function getSubscribersAction(): Promise<SubscriberItem[]> {
    await guard();
    const now = new Date();
    const subs = await prisma.userSubscription.findMany({
        where: { status: { in: ["ACTIVE", "PAUSED"] }, expiresAt: { gt: now } },
        include: {
            user: { select: { id: true, fullName: true, email: true } },
            plan: { include: { benefitQuotas: true } },
            usages: { select: { benefitType: true, usedAt: true } },
        },
        orderBy: { expiresAt: "asc" },
    });
    return Promise.all(
        subs.map(async (s) => {
            const q = await quotaFor(s.plan);
            const from = usagePeriodStart(s);
            const inPeriod = s.usages.filter((u) => u.usedAt >= from);
            return {
                subscriptionId: s.id,
                userId: s.user.id,
                fullName: s.user.fullName,
                email: s.user.email,
                planName: s.plan.name,
                status: s.status,
                stripeStatus: s.stripeStatus,
                renewsAt: s.expiresAt.toISOString(),
                cancelAtPeriodEnd: s.cancelAtPeriodEnd,
                fullUsed: inPeriod.filter((u) => u.benefitType === "FULL_SERVICE").length,
                fullLimit: q.fullServicesCount + s.bonusVisits,
                refreshUsed: inPeriod.filter((u) => u.benefitType === "REFRESH_SERVICE").length,
                refreshLimit: q.refreshServicesCount,
                bonusVisits: s.bonusVisits,
            };
        })
    );
}

async function subscriberOp(subscriptionId: string, action: string, run: () => Promise<{ ok: boolean; message: string }>) {
    const admin = await guard();
    try {
        const res = await run();
        if (res.ok) {
            await recordAuditLog({ userId: admin.id, action, entity: "UserSubscription", entityId: subscriptionId });
            revalidatePath("/admin/membership");
        }
        return res.ok ? { success: true, message: res.message } : { error: res.message };
    } catch (err) {
        console.error(`Błąd ${action}:`, err);
        return { error: err instanceof Error ? err.message : "Operacja nie powiodła się." };
    }
}

/** Wstrzymanie / wznowienie przez salon (np. kontuzja, wyjazd). */
export async function pauseSubscriberAction(subscriptionId: string, paused: boolean) {
    return subscriberOp(subscriptionId, paused ? "SUBSCRIPTION_PAUSED" : "SUBSCRIPTION_RESUMED", () => setSubscriptionPaused(subscriptionId, paused));
}

/** Anulowanie z końcem okresu / cofnięcie anulowania. */
export async function cancelAtPeriodEndAction(subscriptionId: string, cancel: boolean) {
    return subscriberOp(subscriptionId, cancel ? "SUBSCRIPTION_CANCEL_SCHEDULED" : "SUBSCRIPTION_CANCEL_REVOKED", () => setCancelAtPeriodEnd(subscriptionId, cancel));
}

/** Jednorazowa darmowa wizyta w bieżącym okresie (zerowana przy odnowieniu). */
export async function addBonusVisitAction(subscriptionId: string) {
    return subscriberOp(subscriptionId, "SUBSCRIPTION_BONUS_VISIT", async () => {
        const res = await prisma.userSubscription.updateMany({
            where: { id: subscriptionId, status: "ACTIVE" },
            data: { bonusVisits: { increment: 1 } },
        });
        if (res.count > 0) await notifyVipBonusVisit(subscriptionId);
        return res.count > 0
            ? { ok: true, message: "Dodano darmową wizytę w bieżącym okresie." }
            : { ok: false, message: "Darmową wizytę można dodać tylko do aktywnej subskrypcji." };
    });
}

export interface VipServiceItem {
    id: string;
    name: string;
    category: ServiceCategory;
    price: number;
    isActive: boolean;
    mode: VipServiceMode;
}

/** Usługi główne z trybem rozliczenia w pakiecie VIP (pełna wizyta, odświeżenie, nieobjęta). */
export async function getVipServicesAction(): Promise<VipServiceItem[]> {
    await assertPermission("MANAGE_SERVICES");
    const services = await prisma.service.findMany({
        where: { isAddon: false },
        select: { id: true, name: true, category: true, price: true, isActive: true, isVipRefresh: true, vipExcluded: true },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });
    return services.map((s) => ({ id: s.id, name: s.name, category: s.category, price: Number(s.price), isActive: s.isActive, mode: vipModeOf(s) }));
}

/**
 * Ustawia, jak usługa rozlicza się w pakiecie VIP.
 * @param serviceId - ID usługi głównej.
 * @param mode - FULL (pula wizyt), REFRESH (pula odświeżeń) albo NONE (płatna wg cennika).
 */
export async function setServiceVipModeAction(serviceId: string, mode: VipServiceMode): Promise<{ success?: true; error?: string }> {
    const admin = await assertPermission("MANAGE_SERVICES");
    await assertFeatureEnabled("vipClub");
    if (!["FULL", "REFRESH", "NONE"].includes(mode)) return { error: "Nieznany tryb." };
    const service = await prisma.service.findUnique({ where: { id: serviceId }, select: { id: true, isAddon: true, isVipRefresh: true, vipExcluded: true } });
    if (!service || service.isAddon) return { error: "Nie znaleziono usługi." };
    const data = { isVipRefresh: mode === "REFRESH", vipExcluded: mode === "NONE" };
    await prisma.service.update({ where: { id: serviceId }, data });
    await recordAuditLog({
        userId: admin.id,
        action: "SERVICE_UPDATED",
        entity: "Service",
        entityId: serviceId,
        oldValues: { vipMode: vipModeOf(service) },
        newValues: { vipMode: mode },
    });
    revalidatePath("/admin/membership");
    revalidatePath("/admin/services");
    revalidatePath("/reservations");
    return { success: true };
}

/** Próg aktywnych subskrypcji dla etykiety „Najczęściej wybierany” (null = wyłączona). */
export async function getVipPopularThresholdAction(): Promise<number | null> {
    await assertPermission("MANAGE_SERVICES");
    const s = await prisma.salonSettings.findUnique({ where: { id: "default" }, select: { vipPopularMinSubscribers: true } });
    return s?.vipPopularMinSubscribers ?? null;
}

/**
 * Włącza etykietę „Najczęściej wybierany” od podanej liczby aktywnych subskrypcji albo ją wyłącza.
 * @param minSubscribers - Próg 1–1000 albo null (wyłączona).
 */
export async function setVipPopularThresholdAction(minSubscribers: number | null): Promise<{ success?: true; error?: string }> {
    const admin = await guard();
    if (minSubscribers !== null && !(Number.isInteger(minSubscribers) && minSubscribers >= 1 && minSubscribers <= 1000)) {
        return { error: "Podaj liczbę od 1 do 1000." };
    }
    await prisma.salonSettings.upsert({
        where: { id: "default" },
        update: { vipPopularMinSubscribers: minSubscribers },
        create: { id: "default", vipPopularMinSubscribers: minSubscribers },
    });
    await recordAuditLog({ userId: admin.id, action: "VIP_POPULAR_BADGE_UPDATED", entity: "SalonSettings", entityId: "default", newValues: { vipPopularMinSubscribers: minSubscribers } });
    revalidateMembership();
    revalidatePath("/profile/billing");
    return { success: true };
}
