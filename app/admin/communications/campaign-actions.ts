"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { escapeHtml } from "@/lib/notifications/email-layout";
import { cancelScheduledCampaign, enqueueCampaign, processCampaignQueue } from "@/lib/marketing/campaign-queue";
import {
    canReceive,
    loadAudience,
    type AudiencePreset,
    type BroadcastChannel,
} from "@/lib/marketing/audiences";

export interface CampaignPreview {
    audienceSize: number;
    recipients: Record<BroadcastChannel, number>;
}

export interface CampaignInput {
    preset: AudiencePreset;
    barberId?: string;
    channels: BroadcastChannel[];
    title: string;
    message: string;
    scheduledAt?: string | null;
}

export interface CampaignListItem {
    id: string;
    title: string;
    status: string;
    channels: string[];
    scheduledAt: string | null;
    sentAt: string | null;
    createdAt: string;
    totalRecipients: number;
    queued: number;
    sent: number;
    failed: number;
}

/** Podgląd: liczba odbiorców i koszt przed wysyłką. */
export async function previewCampaignAction(input: Omit<CampaignInput, "title">): Promise<CampaignPreview> {
    await assertPermission("MANAGE_COMMUNICATIONS");
    const audience = await loadAudience(input.preset, { barberId: input.barberId });
    const recipients: Record<BroadcastChannel, number> = {
        IN_APP: audience.filter((m) => canReceive(m, "IN_APP")).length,
        EMAIL: audience.filter((m) => canReceive(m, "EMAIL")).length,
    };
    return { audienceSize: audience.length, recipients };
}

/**
 * Wysyłka kampanii: odbiorcy trafiają do kolejki (QUEUED), kampania ma status SENDING albo SCHEDULED.
 * Przy wysyłce „teraz” pierwsza porcja idzie od razu (małe kampanie kończą się w tej akcji),
 * resztę wysyła cron /api/cron/campaigns po CAMPAIGN_BATCH_SIZE odbiorców.
 */
export async function sendCampaignAction(
    input: CampaignInput
): Promise<{ error?: string; success?: boolean; scheduled?: boolean; queued?: Record<BroadcastChannel, number>; remaining?: number }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const title = input.title.trim();
    const message = input.message.trim();
    if (!title || !message) return { error: "Uzupełnij tytuł i treść." };
    if (input.channels.length === 0) return { error: "Wybierz co najmniej jeden kanał." };
    if (input.channels.some((c) => c !== "IN_APP" && c !== "EMAIL")) return { error: "Nieznany kanał wysyłki." };
    if (input.preset === "BY_BARBER" && !input.barberId) return { error: "Wybierz barbera." };

    let scheduledAt: Date | null = null;
    if (input.scheduledAt) {
        scheduledAt = new Date(input.scheduledAt);
        if (Number.isNaN(scheduledAt.getTime())) return { error: "Nieprawidłowa data wysyłki." };
        if (scheduledAt.getTime() < Date.now() - 60_000) return { error: "Wybrany termin wysyłki już minął." };
        if (scheduledAt.getTime() < Date.now() + 60_000) scheduledAt = null;
        else if (scheduledAt.getTime() > Date.now() + 90 * 86_400_000) return { error: "Kampanię można zaplanować maks. 90 dni naprzód." };
    }

    const audience = await loadAudience(input.preset, { barberId: input.barberId });
    const campaign = await prisma.notificationCampaign.create({
        data: {
            title,
            message,
            channels: input.channels,
            targetFilter: { preset: input.preset, barberId: input.barberId ?? null },
            status: scheduledAt ? "SCHEDULED" : "SENDING",
            scheduledAt,
            totalRecipients: audience.length,
        },
    });
    const queued = await enqueueCampaign(campaign.id, audience, input.channels);

    await recordAuditLog({
        userId: admin.id,
        action: scheduledAt ? "CAMPAIGN_SCHEDULED" : "CAMPAIGN_QUEUED",
        entity: "NotificationCampaign",
        entityId: campaign.id,
        newValues: { preset: input.preset, barberId: input.barberId ?? null, channels: input.channels, queued, scheduledAt: scheduledAt?.toISOString() ?? null },
    });

    let remaining = 0;
    if (!scheduledAt) {
        await processCampaignQueue({ campaignId: campaign.id });
        remaining = await prisma.notificationDeliveryLog.count({ where: { campaignId: campaign.id, status: { in: ["QUEUED", "PROCESSING"] } } });
    }
    revalidatePath("/admin/communications");
    return { success: true, scheduled: Boolean(scheduledAt), queued, remaining };
}

/** Ostatnie kampanie z postępem kolejki. */
export async function getCampaignsAction(): Promise<CampaignListItem[]> {
    await assertPermission("MANAGE_COMMUNICATIONS");
    const campaigns = await prisma.notificationCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 20 });
    const groups = await prisma.notificationDeliveryLog.groupBy({
        by: ["campaignId", "status"],
        where: { campaignId: { in: campaigns.map((c) => c.id) } },
        _count: { _all: true },
    });
    const tally = (id: string, statuses: string[]) =>
        groups.filter((g) => g.campaignId === id && statuses.includes(g.status)).reduce((a, g) => a + g._count._all, 0);
    return campaigns.map((c) => ({
        id: c.id,
        title: c.title,
        status: c.status,
        channels: c.channels,
        scheduledAt: c.scheduledAt?.toISOString() ?? null,
        sentAt: c.sentAt?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
        totalRecipients: c.totalRecipients,
        queued: tally(c.id, ["QUEUED", "PROCESSING"]),
        sent: tally(c.id, ["SENT", "DELIVERED"]),
        failed: tally(c.id, ["FAILED", "BOUNCED", "COMPLAINED"]),
    }));
}

/** „Anuluj” dla kampanii zaplanowanej, która jeszcze nie ruszyła. */
export async function cancelCampaignAction(campaignId: string): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const ok = await cancelScheduledCampaign(campaignId);
    if (!ok) return { error: "Tę kampanię już wysłano albo anulowano." };
    await recordAuditLog({ userId: admin.id, action: "CAMPAIGN_CANCELLED", entity: "NotificationCampaign", entityId: campaignId });
    revalidatePath("/admin/communications");
    return { success: true };
}

/**
 * „Wyślij test do mnie”: ta sama treść wyłącznie na konto osoby wysyłającej (w aplikacji i e-mailem, jeśli zaznaczony),
 * bez kolejki i zgód marketingowych, z dopiskiem [TEST]. Kampania do klientów nigdy nie trafia do personelu.
 */
export async function sendCampaignTestAction(input: Pick<CampaignInput, "title" | "message" | "channels">): Promise<{ error?: string; success?: boolean; inApp?: boolean; email?: string | null }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const title = input.title.trim();
    const message = input.message.trim();
    if (!title || !message) return { error: "Uzupełnij tytuł i treść." };
    const me = await prisma.user.findUnique({ where: { id: admin.id }, select: { email: true } });

    await prisma.notification.create({
        data: { userId: admin.id, title: `[TEST] ${title}`, message, type: "PROMOTION", linkUrl: "/reservations" },
    });
    let email: string | null = null;
    if (input.channels.includes("EMAIL") && me?.email) {
        const res = await sendEmail({
            to: me.email,
            subject: `[TEST] ${title}`,
            text: `${message}\n\n—\nTo jest test kampanii. Klienci dostaną link rezygnacji.`,
            html: `<p>${escapeHtml(message).replace(/\n/g, "<br>")}</p><hr><p style="font-size:12px;color:#888">To jest test kampanii — klienci dostaną tu link „Wypisz się”.</p>`,
        });
        if (!res.success) return { error: `Powiadomienie w aplikacji zapisane, ale e-mail nie wyszedł: ${res.error ?? "błąd dostawcy"}.` };
        email = me.email;
    }
    revalidatePath("/admin", "layout");
    return { success: true, inApp: true, email };
}
