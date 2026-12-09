import { createClient } from "@/utils/supabase/server";
import { prisma } from "@/lib/prisma";
import { getPopularPlanId } from "@/lib/membership/popular-plan-data";
import { redirect } from "next/navigation";
import BillingClient, {
    BillingDocument,
    BillingPlan,
    BillingSubscription,
} from "./_components/BillingClient";

export const metadata = { title: "Płatności i Klub VIP" };

export const dynamic = "force-dynamic";

/**
 * Strona rozliczeń i subskrypcji w profilu: pobiera subskrypcję klienta i dostępne plany i przekazuje je do BillingClient.
 * @returns Strona rozliczeń.
 * @throws Przekierowuje na logowanie, gdy użytkownik nie jest zalogowany.
 */
export default async function SubscriptionBillingPage() {
    const supabase = await createClient();
    const {
        data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser) {
        redirect("/login?redirect=/profile/billing");
    }

    const [dbUser, activeSubscription, rawPlans, transactions, invoiced, popularPlanId] = await Promise.all([
        prisma.user.findUnique({
            where: { id: authUser.id },
            select: { id: true, fullName: true, email: true, createdAt: true, stripeCustomerId: true },
        }),
        prisma.userSubscription.findFirst({
            where: {
                userId: authUser.id,
                status: { in: ["ACTIVE", "PAUSED", "CANCELED"] },
                expiresAt: { gt: new Date() },
            },
            include: { plan: true },
            orderBy: { createdAt: "desc" },
        }),
        prisma.membershipPlan.findMany({
            where: { isActive: true },
            orderBy: { price: "asc" },
        }),
        prisma.transaction.findMany({
            where: { userId: authUser.id, type: { in: ["APPOINTMENT", "REFUND"] } },
            orderBy: { createdAt: "desc" },
            take: 24,
            select: { id: true, number: true, createdAt: true, totalAmount: true, paymentMethod: true, type: true, receiptUrl: true, refundOf: { select: { receiptUrl: true } } },
        }),
        prisma.userSubscription.findMany({
            where: { userId: authUser.id, lastInvoiceUrl: { not: null } },
            orderBy: { lastInvoiceAt: "desc" },
            take: 6,
            select: { id: true, lastInvoiceUrl: true, lastInvoiceAt: true, plan: { select: { name: true, price: true } } },
        }),
        getPopularPlanId().catch(() => null),
    ]);

    const documents: BillingDocument[] = [
        ...invoiced.map((s) => ({
            id: `inv-${s.id}`,
            date: (s.lastInvoiceAt ?? new Date()).toISOString(),
            label: `Karnet ${s.plan.name}`,
            amount: s.plan.price,
            kind: "STRIPE_INVOICE" as const,
            url: s.lastInvoiceUrl,
        })),
        ...transactions.map((t) => {
            const online = t.paymentMethod === "ONLINE";
            const url = t.type === "REFUND" ? t.refundOf?.receiptUrl ?? null : t.receiptUrl;
            return {
                id: t.id,
                date: t.createdAt.toISOString(),
                label: `${t.type === "REFUND" ? "Zwrot" : "Wizyta"} · ${t.number}`,
                amount: Number(t.totalAmount),
                kind: online ? (url ? ("STRIPE_RECEIPT" as const) : ("STRIPE_PENDING" as const)) : ("IN_SALON" as const),
                url: online ? url : null,
            };
        }),
    ].sort((a, b) => b.date.localeCompare(a.date));

    const availablePlans: BillingPlan[] = rawPlans.map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        interval: p.interval,
        features: p.features,
        isPopular: p.id === popularPlanId,
    }));

    const pendingPlan = activeSubscription?.pendingPlanId
        ? await prisma.membershipPlan.findUnique({ where: { id: activeSubscription.pendingPlanId }, select: { id: true, name: true, price: true } })
        : null;

    const formattedActiveSub: BillingSubscription | null = activeSubscription
        ? {
            id: activeSubscription.id,
            status: activeSubscription.status,
            expiresAt: activeSubscription.expiresAt.toISOString(),
            cancelAtPeriodEnd: activeSubscription.cancelAtPeriodEnd,
            paymentMethod: activeSubscription.paymentMethod,
            createdAt: activeSubscription.createdAt.toISOString(),
            plan: {
                id: activeSubscription.plan.id,
                name: activeSubscription.plan.name,
                price: activeSubscription.plan.price,
                interval: activeSubscription.plan.interval,
                features: activeSubscription.plan.features,
                isPopular: activeSubscription.plan.id === popularPlanId,
            },
            pendingPlan: pendingPlan ? { id: pendingPlan.id, name: pendingPlan.name, price: Number(pendingPlan.price) } : null,
        }
        : null;

    return (
        <BillingClient
            user={{
                id: authUser.id,
                fullName: dbUser?.fullName || "Twoje konto",
                email: dbUser?.email || authUser.email || "",
                createdAt: dbUser?.createdAt ? dbUser.createdAt.toISOString() : new Date().toISOString(),
            }}
            activeSubscription={formattedActiveSub}
            availablePlans={availablePlans}
            documents={documents}
            hasStripeCustomer={Boolean(dbUser?.stripeCustomerId)}
        />
    );
}
