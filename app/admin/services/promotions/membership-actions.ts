"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { addDaysToDayKey, warsawDayStart } from "@/lib/admin/warsaw-range";
import { toWarsawDayKey } from "@/lib/db/locks";
import { couponAmountOff, validatePlanDiscount, type PromoDiscountType } from "@/lib/membership/promo-shared";

export interface AdminMembershipPromotionPlan {
    planId: string;
    discountType: PromoDiscountType;
    discountValue: number;
    hasCoupon: boolean;
}

export interface AdminMembershipPromotion {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    plans: AdminMembershipPromotionPlan[];
}

export interface MembershipPlanOption {
    id: string;
    name: string;
    price: number;
    hasStripePrice: boolean;
}

export interface MembershipPromotionInput {
    name: string;
    startDate: string;
    endDate: string;
    plans: Array<{ planId: string; discountType: PromoDiscountType; discountValue: number }>;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERMISSION = "MANAGE_SERVICES" as const;

function revalidateViews() {
    revalidatePath("/admin/services/promotions");
    revalidatePath("/membership");
    revalidatePath("/", "layout");
}

async function stripeClient() {
    const { stripe } = await import("@/lib/stripe");
    return stripe;
}

async function createPlanCoupon(args: { promotionId: string; promoName: string; plan: { id: string; name: string; price: number; stripePriceId: string }; discountType: PromoDiscountType; discountValue: number; endDate: Date }): Promise<string> {
    const stripe = await stripeClient();
    const price = await stripe.prices.retrieve(args.plan.stripePriceId);
    const product = typeof price.product === "string" ? price.product : price.product.id;
    const coupon = await stripe.coupons.create({
        name: `${args.promoName} – ${args.plan.name}`.slice(0, 40),
        duration: "once",
        amount_off: couponAmountOff(args.plan.price, args),
        currency: "pln",
        applies_to: { products: [product] },
        redeem_by: Math.floor(args.endDate.getTime() / 1000),
        metadata: { promotionId: args.promotionId, planId: args.plan.id, source: "freshcut-admin" },
    });
    return coupon.id;
}

async function deleteCoupons(ids: Array<string | null>) {
    const stripe = await stripeClient();
    for (const id of ids) {
        if (!id) continue;
        try {
            await stripe.coupons.del(id);
        } catch (err) {
            console.warn("[vip-promo] Usuwanie kuponu Stripe:", err instanceof Error ? err.message : err);
        }
    }
}

/** Tworzy kupony dla pozycji promocji; przy błędzie usuwa już utworzone i rzuca dalej. */
async function attachCoupons(promotionId: string, promoName: string, endDate: Date) {
    const items = await prisma.membershipPromotionPlan.findMany({
        where: { promotionId },
        include: { plan: { select: { id: true, name: true, price: true, stripePriceId: true } } },
    });
    const created: string[] = [];
    try {
        for (const it of items) {
            if (!it.plan.stripePriceId) throw new Error(`Plan „${it.plan.name}” nie ma ceny w Stripe.`);
            const couponId = await createPlanCoupon({
                promotionId,
                promoName,
                plan: { id: it.plan.id, name: it.plan.name, price: it.plan.price, stripePriceId: it.plan.stripePriceId },
                discountType: it.discountType,
                discountValue: Number(it.discountValue),
                endDate,
            });
            created.push(couponId);
            await prisma.membershipPromotionPlan.update({ where: { id: it.id }, data: { stripeCouponId: couponId } });
        }
    } catch (err) {
        await deleteCoupons(created);
        await prisma.membershipPromotionPlan.updateMany({ where: { promotionId }, data: { stripeCouponId: null } });
        throw err;
    }
}

/** Promocje Klubu VIP z planami i rabatami oraz lista aktywnych planów do kreatora. */
export async function getMembershipPromotionsAction(): Promise<{ promotions: AdminMembershipPromotion[]; plans: MembershipPlanOption[] }> {
    await assertPermission(PERMISSION);
    const [rows, plans] = await Promise.all([
        prisma.promotion.findMany({ where: { targetType: "MEMBERSHIP" }, include: { membershipPlans: true }, orderBy: { createdAt: "desc" } }),
        prisma.membershipPlan.findMany({ where: { isActive: true }, orderBy: { price: "asc" }, select: { id: true, name: true, price: true, stripePriceId: true } }),
    ]);
    return {
        promotions: rows.map((r) => ({
            id: r.id,
            name: r.name,
            startDate: toWarsawDayKey(r.startDate),
            endDate: toWarsawDayKey(r.endDate),
            isActive: r.isActive,
            plans: r.membershipPlans.map((p) => ({ planId: p.planId, discountType: p.discountType, discountValue: Number(p.discountValue), hasCoupon: Boolean(p.stripeCouponId) })),
        })),
        plans: plans.map((p) => ({ id: p.id, name: p.name, price: p.price, hasStripePrice: Boolean(p.stripePriceId) })),
    };
}

/** Tworzy promocję Klubu VIP z rabatem na pierwszy miesiąc dla zaznaczonych planów i kuponami Stripe dla każdego planu. */
export async function createMembershipPromotionAction(input: MembershipPromotionInput): Promise<{ error?: string; success?: boolean }> {
    const admin = await assertPermission(PERMISSION);
    const name = input.name.trim();
    if (!name || name.length > 80) return { error: "Podaj nazwę promocji (do 80 znaków)." };
    if (!DAY_KEY_RE.test(input.startDate) || !DAY_KEY_RE.test(input.endDate) || input.startDate > input.endDate) return { error: "Nieprawidłowy zakres dat." };
    if (input.endDate < toWarsawDayKey(new Date())) return { error: "Promocja nie może kończyć się w przeszłości." };
    if (input.plans.length === 0) return { error: "Zaznacz co najmniej jeden plan." };
    if (new Set(input.plans.map((p) => p.planId)).size !== input.plans.length) return { error: "Plan powtarza się na liście." };

    const plans = await prisma.membershipPlan.findMany({ where: { id: { in: input.plans.map((p) => p.planId) }, isActive: true }, select: { id: true, name: true, price: true, stripePriceId: true } });
    if (plans.length !== input.plans.length) return { error: "Wybrany plan nie jest już dostępny." };
    for (const it of input.plans) {
        const plan = plans.find((p) => p.id === it.planId)!;
        if (!plan.stripePriceId) return { error: `Plan „${plan.name}” nie ma ceny w Stripe – uzupełnij ją w Klubie VIP.` };
        const err = validatePlanDiscount(plan.name, plan.price, { discountType: it.discountType, discountValue: Number(it.discountValue) });
        if (err) return { error: err };
    }

    const startDate = warsawDayStart(input.startDate);
    const endDate = new Date(warsawDayStart(addDaysToDayKey(input.endDate, 1)).getTime() - 1);
    const promo = await prisma.promotion.create({
        data: {
            name,
            discountType: "PERCENTAGE",
            discountValue: 0,
            targetType: "MEMBERSHIP",
            startDate,
            endDate,
            isActive: true,
            membershipPlans: { create: input.plans.map((p) => ({ planId: p.planId, discountType: p.discountType, discountValue: Number(p.discountValue) })) },
        },
    });
    try {
        await attachCoupons(promo.id, name, endDate);
    } catch (err) {
        await prisma.promotion.delete({ where: { id: promo.id } });
        console.error("[vip-promo] Tworzenie kuponów Stripe:", err);
        return { error: "Nie udało się utworzyć rabatu w Stripe. Sprawdź połączenie ze Stripe i spróbuj ponownie." };
    }
    await recordAuditLog({ userId: admin.id, action: "MEMBERSHIP_PROMOTION_CREATED", entity: "Promotion", entityId: promo.id, newValues: { name, startDate: input.startDate, endDate: input.endDate, plans: input.plans } });
    revalidateViews();
    return { success: true };
}

/** Włącza albo wyłącza promocję Klubu VIP; wyłączenie usuwa kupony Stripe, włączenie tworzy je ponownie. */
export async function toggleMembershipPromotionAction(id: string): Promise<{ error?: string; success?: boolean }> {
    const admin = await assertPermission(PERMISSION);
    const p = await prisma.promotion.findFirst({ where: { id, targetType: "MEMBERSHIP" }, include: { membershipPlans: { select: { stripeCouponId: true } } } });
    if (!p) return { error: "Nie znaleziono promocji." };
    if (p.isActive) {
        await deleteCoupons(p.membershipPlans.map((m) => m.stripeCouponId));
        await prisma.$transaction([
            prisma.membershipPromotionPlan.updateMany({ where: { promotionId: id }, data: { stripeCouponId: null } }),
            prisma.promotion.update({ where: { id }, data: { isActive: false } }),
        ]);
    } else {
        if (p.endDate.getTime() < Date.now()) return { error: "Promocja już się zakończyła – utwórz nową." };
        try {
            await attachCoupons(id, p.name, p.endDate);
            await prisma.promotion.update({ where: { id }, data: { isActive: true } });
        } catch (err) {
            console.error("[vip-promo] Ponowne włączenie:", err);
            return { error: "Nie udało się utworzyć rabatu w Stripe." };
        }
    }
    await recordAuditLog({ userId: admin.id, action: "MEMBERSHIP_PROMOTION_TOGGLED", entity: "Promotion", entityId: id, newValues: { isActive: !p.isActive } });
    revalidateViews();
    return { success: true };
}

/** Usuwa promocję Klubu VIP razem z jej kuponami Stripe. */
export async function deleteMembershipPromotionAction(id: string): Promise<{ error?: string; success?: boolean }> {
    const admin = await assertPermission(PERMISSION);
    const p = await prisma.promotion.findFirst({ where: { id, targetType: "MEMBERSHIP" }, include: { membershipPlans: { select: { stripeCouponId: true } } } });
    if (!p) return { error: "Nie znaleziono promocji." };
    await deleteCoupons(p.membershipPlans.map((m) => m.stripeCouponId));
    await prisma.promotion.delete({ where: { id } });
    await recordAuditLog({ userId: admin.id, action: "MEMBERSHIP_PROMOTION_DELETED", entity: "Promotion", entityId: id, oldValues: { name: p.name } });
    revalidateViews();
    return { success: true };
}
