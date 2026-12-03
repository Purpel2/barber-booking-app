import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { deliveryStatusOf } from "@/lib/notifications/dispatch-status";
import { canReceive, ensureUnsubscribeToken, type AudienceMember, type BroadcastChannel } from "@/lib/marketing/audiences";
import { CAMPAIGN_BATCH_SIZE } from "@/lib/marketing/campaign-constants";

export { CAMPAIGN_BATCH_SIZE };
const STALE_PROCESSING_MS = 10 * 60 * 1000;

/** Adres aplikacji z NEXT_PUBLIC_APP_URL (lokalnie localhost:3000). */
export function appOrigin(): string {
    return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

/** Link rezygnacji widoczny w treści (strona /u/[token]). */
export const unsubscribePageUrl = (token: string) => `${appOrigin()}/u/${token}`;
/** Adres one-click (RFC 8058) dla nagłówka List-Unsubscribe — przyjmuje POST bez interakcji. */
export const unsubscribeOneClickUrl = (token: string) => `${appOrigin()}/api/unsubscribe/${token}`;

/** Nagłówki listy mailingowej (Gmail / Yahoo wymagają ich dla wysyłek marketingowych od 2024 r.). */
export function marketingEmailHeaders(token: string): Record<string, string> {
    return {
        "List-Unsubscribe": `<${unsubscribeOneClickUrl(token)}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    };
}

/** Zamienia znaki specjalne HTML na encje. */
export function escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Zapisuje odbiorców kampanii jako wpisy QUEUED (po jednym na osobę i kanał, tylko ze zgodą). */
export async function enqueueCampaign(campaignId: string, audience: AudienceMember[], channels: BroadcastChannel[]): Promise<Record<BroadcastChannel, number>> {
    const counts: Record<BroadcastChannel, number> = { IN_APP: 0, EMAIL: 0 };
    const rows: Prisma.NotificationDeliveryLogCreateManyInput[] = [];
    for (const channel of channels) {
        for (const m of audience) {
            if (!canReceive(m, channel)) continue;
            counts[channel]++;
            rows.push({
                campaignId,
                userId: m.userId,
                channel,
                recipient: channel === "EMAIL" ? m.email! : m.userId,
                status: "QUEUED",
            });
        }
    }
    for (let i = 0; i < rows.length; i += 1000) {
        await prisma.notificationDeliveryLog.createMany({ data: rows.slice(i, i + 1000) });
    }
    return counts;
}

interface ClaimedRow {
    id: string;
}

export interface QueueRunResult {
    activated: number;
    processed: number;
    sent: number;
    failed: number;
    skipped: number;
    finished: string[];
}

/** Jedno przejście kolejki: aktywacja zaplanowanych, porcja wysyłek, domknięcie zakończonych kampanii. */
export async function processCampaignQueue(options: { limit?: number; now?: Date; campaignId?: string } = {}): Promise<QueueRunResult> {
    const now = options.now ?? new Date();
    const limit = Math.max(1, Math.min(options.limit ?? CAMPAIGN_BATCH_SIZE, 500));

    const { count: activated } = await prisma.notificationCampaign.updateMany({
        where: { status: "SCHEDULED", scheduledAt: { lte: now } },
        data: { status: "SENDING" },
    });
    await prisma.notificationDeliveryLog.updateMany({
        where: { status: "PROCESSING", sentAt: { lt: new Date(now.getTime() - STALE_PROCESSING_MS) } },
        data: { status: "QUEUED" },
    });

    const campaignFilter = options.campaignId ? Prisma.sql`AND c.id = ${options.campaignId}` : Prisma.empty;
    const claimed = await prisma.$queryRaw<ClaimedRow[]>`
        UPDATE "NotificationDeliveryLog" SET "status" = 'PROCESSING', "sentAt" = NOW()
        WHERE "id" IN (
            SELECT l."id" FROM "NotificationDeliveryLog" l
            JOIN "NotificationCampaign" c ON c."id" = l."campaignId"
            WHERE l."status" = 'QUEUED' AND c."status" = 'SENDING' ${campaignFilter}
            ORDER BY l."sentAt" ASC
            LIMIT ${limit}
            FOR UPDATE OF l SKIP LOCKED
        )
        RETURNING "id"`;

    const result: QueueRunResult = { activated, processed: claimed.length, sent: 0, failed: 0, skipped: 0, finished: [] };

    if (claimed.length > 0) {
        const rows = await prisma.notificationDeliveryLog.findMany({
            where: { id: { in: claimed.map((r) => r.id) } },
            include: { campaign: { select: { id: true, title: true, message: true } } },
        });
        const userIds = [...new Set(rows.map((r) => r.userId).filter((v): v is string => Boolean(v)))];
        const users = await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, marketingEmailConsent: true, marketingOptOutAt: true, isArchived: true },
        });
        const consent = new Map(users.map((u) => [u.id, u]));

        const inApp: typeof rows = [];
        for (const row of rows) {
            if (!row.campaign) continue;
            const u = row.userId ? consent.get(row.userId) : undefined;
            const member: AudienceMember = {
                userId: row.userId ?? "",
                fullName: "",
                email: row.channel === "EMAIL" ? row.recipient : null,
                emailConsent: Boolean(u?.marketingEmailConsent),
                optedOut: !u || u.isArchived || Boolean(u.marketingOptOutAt),
            };
            if (!canReceive(member, row.channel as BroadcastChannel)) {
                await prisma.notificationDeliveryLog.update({ where: { id: row.id }, data: { status: "SKIPPED", error: "Brak zgody w chwili wysyłki" } });
                result.skipped++;
                continue;
            }
            if (row.channel === "IN_APP") {
                inApp.push(row);
                continue;
            }
            try {
                const token = await ensureUnsubscribeToken(row.userId!);
                const link = unsubscribePageUrl(token);
                const { title, message } = row.campaign;
                const res = await sendEmail({
                    to: row.recipient,
                    subject: title,
                    text: `${message}\n\n—\nNie chcesz otrzymywać wiadomości? ${link}`,
                    html: `<p>${escapeHtml(message).replace(/\n/g, "<br>")}</p><hr><p style="font-size:12px;color:#888">Nie chcesz otrzymywać wiadomości od Fresh Cut? <a href="${link}">Wypisz się</a>.</p>`,
                    headers: marketingEmailHeaders(token),
                });
                const status = deliveryStatusOf(res);
                await prisma.notificationDeliveryLog.update({
                    where: { id: row.id },
                    data: { status, error: res.error ?? null, providerMessageId: res.messageId, sentAt: new Date(), metadata: { provider: res.provider } },
                });
                if (status === "SENT") result.sent++;
                else if (status === "SKIPPED") result.skipped++;
                else result.failed++;
            } catch (err) {
                await prisma.notificationDeliveryLog.update({
                    where: { id: row.id },
                    data: { status: "FAILED", error: err instanceof Error ? err.message : String(err), sentAt: new Date() },
                });
                result.failed++;
            }
        }

        if (inApp.length > 0) {
            await prisma.$transaction([
                prisma.notification.createMany({
                    data: inApp.map((r) => ({ userId: r.userId!, title: r.campaign!.title, message: r.campaign!.message, type: "PROMOTION" as const, linkUrl: "/reservations" })),
                }),
                prisma.notificationDeliveryLog.updateMany({ where: { id: { in: inApp.map((r) => r.id) } }, data: { status: "DELIVERED", sentAt: new Date() } }),
            ]);
            result.sent += inApp.length;
        }
    }

    const sending = await prisma.notificationCampaign.findMany({
        where: { status: "SENDING", ...(options.campaignId ? { id: options.campaignId } : {}) },
        select: { id: true },
    });
    for (const { id } of sending) {
        const pending = await prisma.notificationDeliveryLog.count({ where: { campaignId: id, status: { in: ["QUEUED", "PROCESSING"] } } });
        if (pending > 0) continue;
        const deliveredCount = await prisma.notificationDeliveryLog.count({ where: { campaignId: id, status: { in: ["SENT", "DELIVERED"] } } });
        const closed = await prisma.notificationCampaign.updateMany({
            where: { id, status: "SENDING" },
            data: { status: "SENT", sentAt: new Date(), deliveredCount },
        });
        if (closed.count > 0) result.finished.push(id);
    }
    return result;
}

/** Anulowanie kampanii zaplanowanej (jeszcze nie rozpoczętej). */
export async function cancelScheduledCampaign(campaignId: string): Promise<boolean> {
    const res = await prisma.notificationCampaign.updateMany({ where: { id: campaignId, status: "SCHEDULED" }, data: { status: "CANCELLED" } });
    if (res.count === 0) return false;
    await prisma.notificationDeliveryLog.updateMany({ where: { campaignId, status: "QUEUED" }, data: { status: "CANCELLED" } });
    return true;
}
