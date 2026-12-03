import { NextRequest, NextResponse } from "next/server";
import { processAppointmentReminders } from "@/lib/cron/reminders";
import { expireAllOutdatedNoShows } from "@/lib/reservations/no-show";
import { processReviewPrompts } from "@/lib/cron/review-prompts";
import { purgeExpiredAbuseLedger } from "@/lib/clients/abuse-ledger";
import { isAuthorizedCronRequest } from "@/lib/cron/auth";

/**
 * Endpoint Cron dla automatycznych przypomnień o wizytach (24h i 2h przed terminem).
 * Obsługuje żądania GET (np. Vercel Cron) oraz POST (np. zewnętrzne webhooks lub wywołania z panelu).
 */
async function handleRemindersCron(req: NextRequest) {
    if (!isAuthorizedCronRequest(req.headers)) {
        return NextResponse.json(
            { error: "Brak autoryzacji." },
            { status: 401 }
        );
    }

    try {
        const searchParams = req.nextUrl.searchParams;
        const targetTimeParam = searchParams.get("targetTime");
        const forceAllParam = searchParams.get("forceAll");

        const targetTime = targetTimeParam ? new Date(targetTimeParam) : undefined;
        const forceAll = forceAllParam === "true" || forceAllParam === "1";

        const result = await processAppointmentReminders({ targetTime, forceAll });

        const noShowResult = await expireAllOutdatedNoShows();

        const reviewPrompts = await processReviewPrompts().catch((err) => {
            console.error("[CRON_REMINDERS] Prośby o opinię nie zostały wysłane:", err);
            return { error: err instanceof Error ? err.message : String(err) };
        });

        const abuseLedgerPurged = await purgeExpiredAbuseLedger().catch((err) => {
            console.error("[CRON_REMINDERS] Czyszczenie rejestru ostrzeżeń nieudane:", err);
            return -1;
        });

        return NextResponse.json({
            success: true,
            abuseLedgerPurged,
            timestamp: new Date().toISOString(),
            result,
            noShowExpiredCount: noShowResult.expiredCount,
            reviewPrompts,
        });
    } catch (error) {
        console.error("[CRON_REMINDERS] Błąd wykonania harmonogramu:", error);
        return NextResponse.json(
            { error: "Wystąpił błąd podczas procesowania przypomnień o wizytach." },
            { status: 500 }
        );
    }
}

/** Uruchomienie crona przypomnień (wywołanie GET z Vercel Cron). */
export async function GET(req: NextRequest) {
    return handleRemindersCron(req);
}

/** Uruchomienie crona przypomnień (wywołanie POST). */
export async function POST(req: NextRequest) {
    return handleRemindersCron(req);
}
