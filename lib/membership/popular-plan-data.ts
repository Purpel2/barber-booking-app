import { prisma } from "@/lib/prisma";
import { pickPopularPlanId } from "@/lib/membership/popular-plan";

/** ID pakietu z etykietą „Najczęściej wybierany” wg aktywnych subskrypcji i progu z ustawień salonu. */
export async function getPopularPlanId(): Promise<string | null> {
    const settings = await prisma.salonSettings.findUnique({ where: { id: "default" }, select: { vipPopularMinSubscribers: true } });
    if (settings?.vipPopularMinSubscribers == null) return null;
    const plans = await prisma.membershipPlan.findMany({
        where: { isActive: true },
        select: {
            id: true,
            _count: { select: { subscriptions: { where: { status: { in: ["ACTIVE", "PAUSED"] }, expiresAt: { gt: new Date() } } } } },
        },
    });
    return pickPopularPlanId(
        plans.map((p) => ({ planId: p.id, count: p._count.subscriptions })),
        settings.vipPopularMinSubscribers
    );
}
