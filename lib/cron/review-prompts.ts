import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { reviewPromptEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { deliveryStatusOf } from "@/lib/notifications/dispatch-status";
import { ensureUnsubscribeToken } from "@/lib/marketing/audiences";
import { marketingEmailHeaders } from "@/lib/marketing/campaign-queue";
import { reviewPromptSkipReason, REVIEW_PROMPT_COOLDOWN_DAYS, type ReviewPromptSkip } from "@/lib/reviews/prompt-policy";

export interface ReviewPromptResult {
    enabled: boolean;
    candidates: number;
    sent: number;
    skippedNoConsent: number;
    skipped: Record<ReviewPromptSkip, number>;
}

const MAX_AGE_MS = 7 * 86_400_000;
const BATCH = 100;

/** Treść prośby o opinię w Google z linkiem rezygnacji. */
export function buildReviewPromptMessage(input: { firstName: string; barberName: string; reviewUrl: string; unsubscribeUrl: string }): string {
    const name = input.firstName ? `${input.firstName}, d` : "D";
    return `${name}ziękujemy za wizytę u ${input.barberName} w Fresh Cut! Oceń nas w Google: ${input.reviewUrl} Rezygnacja: ${input.unsubscribeUrl}`;
}

/** Wysyła prośby o opinię po zakończonych wizytach (zgoda, brak wcześniejszej opinii, odstęp i brak zwrotu) i zwraca raport. */
export async function processReviewPrompts(now: Date = new Date()): Promise<ReviewPromptResult> {
    const settings = await prisma.salonSettings.findUnique({
        where: { id: "default" },
        select: { reviewPromptEnabled: true, googleReviewUrl: true, reviewPromptDelayHours: true },
    });
    if (!settings?.reviewPromptEnabled || !settings.googleReviewUrl) {
        return { enabled: false, candidates: 0, sent: 0, skippedNoConsent: 0, skipped: { NO_CONSENT: 0, ALREADY_REVIEWED: 0, COOLDOWN: 0, REFUNDED: 0 } };
    }

    const delayMs = Math.max(0, settings.reviewPromptDelayHours) * 3_600_000;
    const candidates = await prisma.reservation.findMany({
        where: {
            status: "COMPLETED",
            reviewPromptSentAt: null,
            review: null,
            endTime: { lte: new Date(now.getTime() - delayMs), gte: new Date(now.getTime() - MAX_AGE_MS) },
        },
        include: {
            barber: { select: { name: true } },
            user: {
                select: {
                    id: true,
                    firstName: true,
                    email: true,
                    reviewEmailConsent: true,
                    marketingOptOutAt: true,
                    lastReviewPromptAt: true,
                    _count: { select: { reviews: true } },
                },
            },
            transaction: { select: { _count: { select: { refunds: true } } } },
        },
        orderBy: { endTime: "asc" },
        take: BATCH,
    });

    const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    let sent = 0;
    const skipped: Record<ReviewPromptSkip, number> = { NO_CONSENT: 0, ALREADY_REVIEWED: 0, COOLDOWN: 0, REFUNDED: 0 };
    const sentNow = new Map<string, Date>();
    let salon: Awaited<ReturnType<typeof getPublicSalonProfile>> | undefined;

    for (const r of candidates) {
        const claimed = await prisma.reservation.updateMany({
            where: { id: r.id, reviewPromptSentAt: null },
            data: { reviewPromptSentAt: now },
        });
        if (claimed.count === 0) continue;

        const skip = reviewPromptSkipReason({
            hasEmail: Boolean(r.user.email),
            reviewEmailConsent: r.user.reviewEmailConsent,
            optedOut: Boolean(r.user.marketingOptOutAt),
            reviewsCount: r.user._count.reviews,
            lastReviewPromptAt: sentNow.get(r.user.id) ?? r.user.lastReviewPromptAt,
            refunded: (r.transaction?._count.refunds ?? 0) > 0,
            now,
            cooldownDays: REVIEW_PROMPT_COOLDOWN_DAYS,
        });
        if (skip || !r.user.email) {
            skipped[skip ?? "NO_CONSENT"]++;
            continue;
        }
        const token = await ensureUnsubscribeToken(r.user.id);
        const unsubscribeUrl = `${origin}/u/${token}`;
        const message = buildReviewPromptMessage({
            firstName: r.user.firstName,
            barberName: r.barber.name,
            reviewUrl: settings.googleReviewUrl,
            unsubscribeUrl,
        });
        salon ??= await getPublicSalonProfile().catch(() => null);
        const to = r.user.email;
        const res = await sendEmail({
            to,
            subject: "Jak było? Oceń wizytę w Fresh Cut",
            text: message,
            html: reviewPromptEmailHtml({ firstName: r.user.firstName, barberName: r.barber.name, reviewUrl: settings.googleReviewUrl, unsubscribeUrl, salon }),
            headers: marketingEmailHeaders(token),
        });
        await prisma.notificationDeliveryLog.create({
            data: {
                referenceId: r.id,
                userId: r.user.id,
                channel: "EMAIL",
                recipient: to,
                status: deliveryStatusOf(res),
                error: res.error ?? null,
                metadata: { kind: "REVIEW_PROMPT" },
            },
        });
        if (res.success) {
            sent++;
            sentNow.set(r.user.id, now);
            await prisma.user.update({ where: { id: r.user.id }, data: { lastReviewPromptAt: now } });
        }
    }

    return { enabled: true, candidates: candidates.length, sent, skippedNoConsent: skipped.NO_CONSENT, skipped };
}
