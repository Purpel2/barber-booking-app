import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import type Stripe from "stripe";
import { cancelExpiredCheckout, confirmOnlinePayment } from "@/lib/finance/online-payment";
import { syncSubscriptionFromStripe } from "@/lib/membership/billing";
import { notifyVipEnded, notifyVipPaymentFailed, notifyVipRenewed } from "@/lib/membership/vip-notifications";
import { linkStripeCustomer, recordInvoicePaid, recordChargeReceipt } from "@/lib/finance/stripe-documents";

/** ID subskrypcji Stripe dla zdarzeń Klubu VIP (Checkout w trybie subskrypcji, zmiany subskrypcji, faktury). */
function extractMembershipSubscriptionId(event: Stripe.Event): string | null {
    const idOf = (v: unknown): string | null =>
        typeof v === "string" ? v : v && typeof v === "object" && "id" in v ? String((v as { id: string }).id) : null;
    switch (event.type) {
        case "checkout.session.completed": {
            const session = event.data.object as Stripe.Checkout.Session;
            return session.mode === "subscription" ? idOf(session.subscription) : null;
        }
        case "customer.subscription.created":
        case "customer.subscription.updated":
        case "customer.subscription.deleted":
        case "customer.subscription.paused":
        case "customer.subscription.resumed":
            return (event.data.object as Stripe.Subscription).id;
        case "invoice.paid":
        case "invoice.payment_failed": {
            const invoice = event.data.object as Stripe.Invoice & { subscription?: unknown; parent?: { subscription_details?: { subscription?: unknown } } };
            return idOf(invoice.parent?.subscription_details?.subscription ?? invoice.subscription);
        }
        default:
            return null;
    }
}

/**
 * Webhook Stripe:
 * 1. Weryfikuje podpis nagłówka stripe-signature (odrzuca sfałszowane zdarzenia).
 * 2. Każde zdarzenie przetwarza raz (tabela StripeProcessedEvent).
 * 3. Potwierdza płatność za wizytę tylko dla rezerwacji PENDING_PAYMENT (confirmOnlinePayment);
 *    płatność po czasie jest automatycznie zwracana, a checkout.session.expired zwalnia termin.
 */
export async function POST(req: NextRequest) {
    const rawBody = await req.text();
    const sig = req.headers.get("stripe-signature");
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret) {
        console.error("[Stripe Webhook] BŁĄD KRYTYCZNY: Brak skonfigurowanej zmiennej STRIPE_WEBHOOK_SECRET w środowisku.");
        return NextResponse.json(
            { error: "Brak konfiguracji sekretu webhooka na serwerze." },
            { status: 500 }
        );
    }

    if (!sig) {
        console.warn("[Stripe Webhook] Odrzucono żądanie bez nagłówka stripe-signature.");
        return NextResponse.json(
            { error: "Wymagany nagłówek stripe-signature." },
            { status: 400 }
        );
    }

    let event: Stripe.Event;

    try {
        event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[Stripe Webhook] Błąd weryfikacji podpisu cyfrowego:", message);
        return NextResponse.json(
            { error: `Błąd weryfikacji podpisu Stripe: ${message}` },
            { status: 400 }
        );
    }

    const alreadyProcessed = await prisma.stripeProcessedEvent.findUnique({
        where: { id: event.id },
    });

    if (alreadyProcessed) {
        return NextResponse.json({ received: true, duplicate: true });
    }

    const membershipSubscriptionId = extractMembershipSubscriptionId(event);
    if (membershipSubscriptionId) {
        try {
            const sub = await stripe.subscriptions.retrieve(membershipSubscriptionId);
            await syncSubscriptionFromStripe(sub);
            if (event.type === "invoice.paid") {
                const invoice = event.data.object as Stripe.Invoice;
                await recordInvoicePaid(invoice, sub.id);
                if (invoice.billing_reason === "subscription_cycle") await notifyVipRenewed(sub.id);
            }
            if (event.type === "invoice.payment_failed") await notifyVipPaymentFailed(sub.id);
            if (event.type === "customer.subscription.deleted") await notifyVipEnded(sub.id);
            if (event.type === "checkout.session.completed") {
                const session = event.data.object as Stripe.Checkout.Session;
                await linkStripeCustomer(session.metadata?.userId ?? session.client_reference_id, session.customer);
            }
            await prisma.stripeProcessedEvent.create({ data: { id: event.id, type: event.type } });
        } catch (err: unknown) {
            console.error("[Stripe Webhook] Błąd synchronizacji subskrypcji VIP:", err);
            return NextResponse.json({ error: "Błąd synchronizacji subskrypcji." }, { status: 500 });
        }
        return NextResponse.json({ received: true });
    }

    try {
        if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
            const outcome = await confirmOnlinePayment(event.data.object as Stripe.Checkout.Session, "webhook");
            if (outcome.status === "REFUND_FAILED") {
                console.error("[Stripe Webhook] Zwrot płatności po czasie nieudany:", outcome.error);
            }
        } else if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
            await cancelExpiredCheckout(event.data.object as Stripe.Checkout.Session);
        } else if (event.type === "charge.succeeded") {
            await recordChargeReceipt(event.data.object as Stripe.Charge);
        }
    } catch (err: unknown) {
        console.error("[Stripe Webhook] Błąd przetwarzania płatności za wizytę:", err);
        return NextResponse.json({ error: "Błąd przetwarzania płatności." }, { status: 500 });
    }

    await prisma.stripeProcessedEvent.upsert({
        where: { id: event.id },
        create: { id: event.id, type: event.type },
        update: {},
    });

    return NextResponse.json({ received: true });
}
