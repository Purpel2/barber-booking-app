import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron/auth";
import { CAMPAIGN_BATCH_SIZE, processCampaignQueue } from "@/lib/marketing/campaign-queue";

/**
 * Obsługa kolejki kampanii: aktywuje zaplanowane kampanie i wysyła jedną porcję odbiorców (domyślnie 50),
 * tak by zmieścić się w limicie czasu funkcji serverless.
 */
async function handle(req: NextRequest) {
    if (!isAuthorizedCronRequest(req.headers)) {
        return NextResponse.json({ error: "Brak autoryzacji." }, { status: 401 });
    }
    try {
        const result = await processCampaignQueue({ limit: CAMPAIGN_BATCH_SIZE });
        return NextResponse.json({ success: true, timestamp: new Date().toISOString(), ...result });
    } catch (error) {
        console.error("[CRON_CAMPAIGNS] Błąd przetwarzania kolejki:", error);
        return NextResponse.json({ error: "Błąd przetwarzania kolejki kampanii." }, { status: 500 });
    }
}

export const GET = handle;
export const POST = handle;
