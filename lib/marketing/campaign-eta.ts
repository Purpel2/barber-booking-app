export const CAMPAIGN_CRON_MINUTES = 5;

/** Szacowany czas wysyłki kampanii: liczba porcji, najbliższe uruchomienie crona i przewidywany koniec. */
export function estimateCampaignEta(queued: number, now: Date, batchSize = 50, everyMinutes = CAMPAIGN_CRON_MINUTES): { batches: number; nextRunAt: Date; finishAt: Date } | null {
    if (queued <= 0) return null;
    const step = everyMinutes * 60_000;
    const nextRunAt = new Date(Math.ceil((now.getTime() + 1) / step) * step);
    const batches = Math.ceil(queued / batchSize);
    return { batches, nextRunAt, finishAt: new Date(nextRunAt.getTime() + (batches - 1) * step) };
}
