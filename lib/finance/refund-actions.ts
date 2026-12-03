import { stripe } from "@/lib/stripe";

/**
 * Zwrot w Stripe dla transakcji z księgi. Identyfikator płatności pochodzi z kolumny `Transaction.stripePaymentIntentId`;
 * dla wpisów bez tej kolumny odczytywany jest z `notes` (pi_… / cs_…) i logowany.
 * To nie jest Server Action: wywołuje ją akcja z kontrolą ISSUE_REFUNDS.
 */
export async function issueStripeRefund(params: {
    transactionId: string;
    paymentIntentId: string | null | undefined;
    legacyNotes?: string | null;
    alreadyRefunded: number;
    amount: number;
}): Promise<{ refundId: string; paymentIntentId: string } | { error: string }> {
    if (!process.env.STRIPE_SECRET_KEY) {
        return { error: "Brak skonfigurowanego klucza Stripe API w środowisku." };
    }
    const { transactionId, legacyNotes, alreadyRefunded, amount } = params;

    let paymentIntentId = params.paymentIntentId ?? null;
    if (!paymentIntentId) {
        paymentIntentId = legacyNotes?.match(/pi_[a-zA-Z0-9_]+/)?.[0] ?? null;
        if (!paymentIntentId) {
            const sessionId = legacyNotes?.match(/cs_[a-zA-Z0-9_]+/)?.[0];
            if (sessionId) {
                try {
                    const session = await stripe.checkout.sessions.retrieve(sessionId);
                    paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
                } catch (sessionErr) {
                    console.error("Błąd pobierania sesji Stripe podczas zwrotu:", sessionErr);
                }
            }
        }
        if (paymentIntentId) console.warn(`[refund] Transakcja ${transactionId} bez stripePaymentIntentId — użyto starszego zapisu w notatce.`);
    }

    if (!paymentIntentId) {
        return { error: "Nie odnaleziono powiązanego identyfikatora płatności Stripe (PaymentIntent) dla tej transakcji." };
    }

    try {
        const refund = await stripe.refunds.create(
            { payment_intent: paymentIntentId, amount: Math.round(amount * 100), reason: "requested_by_customer", metadata: { transactionId } },
            { idempotencyKey: `refund:${transactionId}:${Math.round(alreadyRefunded * 100)}:${Math.round(amount * 100)}` }
        );
        return { refundId: refund.id, paymentIntentId };
    } catch (stripeErr: unknown) {
        console.error("Błąd Stripe Refund:", stripeErr);
        const msg = stripeErr instanceof Error ? stripeErr.message : "Błąd komunikacji ze Stripe";
        return { error: `Błąd realizacji zwrotu w Stripe: ${msg}` };
    }
}
