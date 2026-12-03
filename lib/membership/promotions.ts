import "server-only";
import { prisma } from "@/lib/prisma";
import { bestPromoForPlan, type MembershipPromo } from "./promo-shared";

/** Trwające promocje Klubu VIP (aktywne, w zakresie dat) z pozycjami planów. */
export async function getActiveMembershipPromos(now = new Date()): Promise<MembershipPromo[]> {
    const rows = await prisma.promotion.findMany({
        where: { targetType: "MEMBERSHIP", isActive: true, startDate: { lte: now }, endDate: { gte: now } },
        select: {
            id: true,
            name: true,
            endDate: true,
            membershipPlans: { select: { planId: true, discountType: true, discountValue: true, stripeCouponId: true } },
        },
        orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
        id: r.id,
        name: r.name,
        endDate: r.endDate.toISOString(),
        plans: r.membershipPlans.map((p) => ({ planId: p.planId, discountType: p.discountType, discountValue: Number(p.discountValue), stripeCouponId: p.stripeCouponId })),
    }));
}

/** Czy na stronie Klubu VIP jest widoczna obniżona cena: trwająca promocja z kuponem Stripe dla aktywnego planu z ceną Stripe. */
export async function hasVisibleMembershipPromo(now = new Date()): Promise<boolean> {
    const promos = await getActiveMembershipPromos(now);
    if (promos.length === 0) return false;
    const plans = await prisma.membershipPlan.findMany({
        where: { isActive: true, stripePriceId: { not: null } },
        select: { id: true, price: true },
    });
    return plans.some((p) => bestPromoForPlan(p.id, p.price, promos) !== null);
}
