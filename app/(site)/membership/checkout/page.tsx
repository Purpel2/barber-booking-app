import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { getActiveMembershipPromos } from "@/lib/membership/promotions";
import { bestPromoForPlan, promoLabel } from "@/lib/membership/promo-shared";

interface CheckoutPageProps {
    searchParams: Promise<{ plan?: string }>;
}

/**
 * Rozpoczyna subskrypcję przez Stripe Checkout w trybie `subscription`.
 * Subskrypcja w bazie powstaje dopiero po zdarzeniu Stripe (webhook).
 */
async function handleSubscribe(formData: FormData) {
    "use server";

    const planId = formData.get("planId") as string;

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
        redirect("/login");
    }

    const plan = await prisma.membershipPlan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive || !plan.stripePriceId) {
        redirect("/membership?error=plan-unavailable");
    }

    const active = await prisma.userSubscription.findFirst({
        where: { userId: user.id, status: { in: ["ACTIVE", "PAUSED"] }, expiresAt: { gt: new Date() } },
        select: { id: true },
    });
    if (active) {
        redirect("/profile/billing?info=already-subscribed");
    }

    const promo = bestPromoForPlan(plan.id, plan.price, await getActiveMembershipPromos());

    const { stripe } = await import("@/lib/stripe");
    const customerRow = await prisma.user.findUnique({ where: { id: user.id }, select: { stripeCustomerId: true } });
    const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        line_items: [{ price: plan.stripePriceId, quantity: 1 }],
        ...(promo?.item.stripeCouponId ? { discounts: [{ coupon: promo.item.stripeCouponId }] } : { allow_promotion_codes: true }),
        ...(customerRow?.stripeCustomerId ? { customer: customerRow.stripeCustomerId } : { customer_email: user.email ?? undefined }),
        client_reference_id: user.id,
        metadata: { userId: user.id, planId: plan.id, ...(promo ? { promotionId: promo.promo.id } : {}) },
        subscription_data: { metadata: { userId: user.id, planId: plan.id } },
        success_url: `${origin}/profile/billing?success=true&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/membership?cancelled=true`,
    });
    if (!session.url) {
        redirect("/membership?error=checkout");
    }
    redirect(session.url);
}

/**
 * Podsumowanie zakupu planu Klubu VIP przed przejściem do płatności Stripe (z ceną promocyjną pierwszego miesiąca).
 * Niezalogowanego klienta kieruje na logowanie, a niedostępny plan wraca na /membership.
 * @param searchParams - Parametr `plan` z identyfikatorem planu.
 * @returns Strona podsumowania zakupu.
 */
export default async function CheckoutPage({ searchParams }: CheckoutPageProps) {
    const params = await searchParams;
    const planParam = params.plan?.trim();

    if (!planParam) {
        redirect("/membership");
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
        redirect(`/login?redirect=${encodeURIComponent(`/membership/checkout?plan=${planParam}`)}`);
    }

    const plans = await prisma.membershipPlan.findMany({ where: { isActive: true } });
    const selectedPlan =
        plans.find((p) => p.id === planParam) ?? plans.find((p) => p.name.trim().toLowerCase() === planParam.toLowerCase());

    if (!selectedPlan) {
        redirect("/membership?error=plan-unavailable");
    }
    const canCheckout = Boolean(selectedPlan.stripePriceId);
    const promo = canCheckout ? bestPromoForPlan(selectedPlan.id, selectedPlan.price, await getActiveMembershipPromos()) : null;

    return (
        <div className="bg-background text-on-surface font-body min-h-screen pt-8 sm:pt-10 md:pt-12 pb-16 px-8 lg:px-20 max-w-4xl mx-auto">
            <div className="max-w-xl mx-auto bg-surface-container-low border border-outline-variant/15 rounded-3xl p-8 md:p-12 shadow-2xl">
                <span className="text-xs uppercase tracking-widest text-primary font-bold block mb-2">Finalizowanie subskrypcji</span>
                <h1 className="font-headline text-3xl font-black uppercase tracking-tight mb-6">Podsumowanie planu</h1>

                <div className="bg-surface-container-high/50 p-6 rounded-2xl border border-outline-variant/10 mb-8 space-y-4">
                    <div className="flex justify-between items-center border-b border-outline-variant/10 pb-4">
                        <div>
                            <h3 className="font-bold text-xl uppercase tracking-tight text-on-surface">{selectedPlan.name}</h3>
                            <p className="text-sm text-on-surface-variant">Rozliczenie {selectedPlan.interval}</p>
                        </div>
                        <div className="text-right">
                            {promo ? (
                                <>
                                    <span className="block text-sm line-through text-on-surface-variant/70">{selectedPlan.price} zł</span>
                                    <span className="text-2xl font-black text-primary">{promo.firstMonth} zł</span>
                                    <span className="block text-xs text-on-surface-variant">1. miesiąc, potem {selectedPlan.price} zł</span>
                                </>
                            ) : (
                                <span className="text-2xl font-black text-primary">{selectedPlan.price} zł</span>
                            )}
                        </div>
                    </div>

                    {promo && (
                        <p className="inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-black uppercase tracking-wider bg-danger-solid text-on-danger">
                            {promo.promo.name}: {promoLabel(promo.item)} na pierwszy miesiąc
                        </p>
                    )}
                    <ul className="space-y-2 pt-2">
                        {selectedPlan.features.map((feat, idx) => (
                            <li key={idx} className="text-xs text-on-surface-variant flex items-center gap-2">
                                <span className="text-primary font-bold">✓</span> {feat}
                            </li>
                        ))}
                    </ul>
                </div>

                {!canCheckout ? (
                    <div role="alert" className="p-4 rounded-xl border border-warning-border bg-warning-bg text-sm text-warning-fg space-y-3">
                        <p>Ten plan nie jest jeszcze dostępny w sprzedaży online. Zapytaj o niego w salonie.</p>
                        <Link href="/membership" className="font-bold underline">← Wróć do planów</Link>
                    </div>
                ) : (
                <form action={handleSubscribe} className="space-y-6">
                    <input type="hidden" name="planId" value={selectedPlan.id} />

                    <div className="bg-primary/5 border border-primary/30 p-4 rounded-xl flex items-center gap-3">
                        <span className="text-xl">🔒</span>
                        <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-primary">Płatność online</p>
                            <p className="text-xs text-on-surface-variant">Przekierujemy Cię do bezpiecznej płatności Stripe (karta lub BLIK). Karnet aktywuje się po potwierdzeniu płatności.</p>
                        </div>
                    </div>

                    <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-between gap-4">
                        <Link href="/membership" className="text-xs uppercase font-bold text-on-surface-variant hover:text-on-surface transition-colors">
                            ← Wróć do planów
                        </Link>
                        <button type="submit" className="bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary px-8 py-4 rounded-xl font-headline font-bold text-sm tracking-wide transition-all cursor-pointer shadow-lg shadow-primary/20">
                            Przejdź do płatności
                        </button>
                    </div>
                </form>
                )}
            </div>
        </div>
    );
}