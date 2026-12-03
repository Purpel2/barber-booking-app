import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";

const idOf = (v: unknown): string | null =>
    typeof v === "string" ? v : v && typeof v === "object" && "id" in v ? String((v as { id: unknown }).id) : null;

/** Przypisuje klienta Stripe do konta (Customer Portal). Nie nadpisuje istniejącego innym klientem. */
export async function linkStripeCustomer(userId: string | null | undefined, customer: unknown): Promise<void> {
    const customerId = idOf(customer);
    if (!userId || !customerId) return;
    await prisma.user
        .updateMany({ where: { id: userId, stripeCustomerId: null }, data: { stripeCustomerId: customerId } })
        .catch((err: unknown) => console.warn("[stripe-documents] Nie przypisano klienta Stripe:", err));
}

/** invoice.paid → link do ostatniej opłaconej faktury subskrypcji VIP. */
export async function recordInvoicePaid(invoice: Stripe.Invoice, subscriptionId: string): Promise<void> {
    const url = invoice.hosted_invoice_url ?? invoice.invoice_pdf ?? null;
    if (!url) return;
    const paidAt = invoice.status_transitions?.paid_at ? new Date(invoice.status_transitions.paid_at * 1000) : new Date();
    await prisma.userSubscription.updateMany({
        where: { stripeSubscriptionId: subscriptionId },
        data: { lastInvoiceUrl: url, lastInvoiceAt: paidAt },
    });
    const sub = await prisma.userSubscription.findUnique({ where: { stripeSubscriptionId: subscriptionId }, select: { userId: true } });
    if (sub) await linkStripeCustomer(sub.userId, invoice.customer);
}

/** charge.succeeded → potwierdzenie płatności przy transakcji wizyty (po stripePaymentIntentId). */
export async function recordChargeReceipt(charge: Stripe.Charge): Promise<void> {
    const pi = idOf(charge.payment_intent);
    if (!pi || !charge.receipt_url) return;
    await prisma.transaction.updateMany({ where: { stripePaymentIntentId: pi, receiptUrl: null }, data: { receiptUrl: charge.receipt_url } });
}

/**
 * Link do potwierdzenia płatności prosto ze Stripe (PaymentIntent → latest_charge.receipt_url) i zapis przy transakcji.
 * Dla płatności sprzed obsługi charge.succeeded albo gdy webhook nie dotarł. null = Stripe nie ma potwierdzenia.
 */
export async function fetchAndStoreReceiptUrl(transactionId: string, paymentIntentId: string): Promise<string | null> {
    if (!process.env.STRIPE_SECRET_KEY) return null;
    const { stripe } = await import("@/lib/stripe");
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
    const charge = pi.latest_charge && typeof pi.latest_charge === "object" ? (pi.latest_charge as Stripe.Charge) : null;
    const url = charge?.receipt_url ?? null;
    if (url) await prisma.transaction.updateMany({ where: { id: transactionId, receiptUrl: null }, data: { receiptUrl: url } });
    return url;
}
