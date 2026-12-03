import { prisma } from "@/lib/prisma";
import { fetchAndStoreReceiptUrl } from "@/lib/finance/stripe-documents";

/**
 * Uzupełnia linki do potwierdzeń Stripe dla płatności online, które ich nie mają (np. gdy webhook nie dotarł).
 * Można uruchamiać wielokrotnie: zmienia tylko transakcje bez receiptUrl.
 *
 * Uruchomienie: `npx tsx prisma/scripts/backfill-stripe-receipts.ts` (wymaga STRIPE_SECRET_KEY i DATABASE_URL).
 */
async function main() {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error("Brak STRIPE_SECRET_KEY.");
    const rows = await prisma.transaction.findMany({
        where: { paymentMethod: "ONLINE", receiptUrl: null, stripePaymentIntentId: { not: null }, type: "APPOINTMENT" },
        select: { id: true, number: true, stripePaymentIntentId: true },
        orderBy: { createdAt: "desc" },
    });
    let filled = 0;
    for (const t of rows) {
        try {
            const url = await fetchAndStoreReceiptUrl(t.id, t.stripePaymentIntentId!);
            if (url) filled++;
            console.log(`${t.number}: ${url ? "uzupełniono" : "Stripe nie ma potwierdzenia"}`);
        } catch (err) {
            console.warn(`${t.number}: błąd Stripe`, err instanceof Error ? err.message : err);
        }
    }
    console.log(`Gotowe: ${filled}/${rows.length} transakcji z potwierdzeniem.`);
}

main()
    .catch((err) => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
