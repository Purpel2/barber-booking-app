/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const db: any = vi.hoisted(() => {
    const db: any = {
        notificationCampaign: { updateMany: vi.fn(), findMany: vi.fn() },
        notificationDeliveryLog: { updateMany: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn(), create: vi.fn(), createMany: vi.fn(), findFirst: vi.fn() },
        notification: { createMany: vi.fn() },
        user: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        reservation: { findUnique: vi.fn() },
        salonSettings: { findUnique: vi.fn().mockResolvedValue(null) },
        $queryRaw: vi.fn(),
    };
    db.$transaction = vi.fn(async (ops: any) => (Array.isArray(ops) ? Promise.all(ops) : ops(db)));
    return db;
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn().mockResolvedValue({ id: "admin1" }) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn().mockResolvedValue(undefined) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { cancelScheduledCampaign, enqueueCampaign, processCampaignQueue } from "@/lib/marketing/campaign-queue";
import { sendCampaignAction } from "@/app/admin/communications/campaign-actions";

beforeEach(() => {
    vi.clearAllMocks();
    db.notificationCampaign.updateMany.mockResolvedValue({ count: 0 });
    db.notificationDeliveryLog.updateMany.mockResolvedValue({ count: 0 });
    db.notificationCampaign.findMany.mockResolvedValue([]);
    db.user.findUnique.mockResolvedValue({ unsubscribeToken: "tok_abcdefghijklmnopq" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Kolejka kampanii", () => {
    it("enqueue: wpisy QUEUED tylko dla osób ze zgodą na kanał", async () => {
        const audience = [
            { userId: "u1", fullName: "A", email: "a@x.pl", emailConsent: true, optedOut: false },
            { userId: "u2", fullName: "B", email: "b@x.pl", emailConsent: false, optedOut: false },
            { userId: "u3", fullName: "C", email: "c@x.pl", emailConsent: true, optedOut: true },
        ];
        const counts = await enqueueCampaign("camp1", audience, ["IN_APP", "EMAIL"]);
        expect(counts).toEqual({ IN_APP: 2, EMAIL: 1 });
        const rows = db.notificationDeliveryLog.createMany.mock.calls[0][0].data;
        expect(rows.every((r: any) => r.status === "QUEUED")).toBe(true);
    });

    it("porcja: wysyłka z nagłówkami rezygnacji, ponowna weryfikacja zgody, domknięcie kampanii", async () => {
        vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://freshcut.pl");
        db.notificationCampaign.updateMany.mockResolvedValueOnce({ count: 1 });
        db.$queryRaw.mockResolvedValue([{ id: "l1" }, { id: "l2" }, { id: "l3" }]);
        const campaign = { id: "camp1", title: "Promo", message: "Treść" };
        db.notificationDeliveryLog.findMany.mockResolvedValue([
            { id: "l1", userId: "u1", channel: "EMAIL", recipient: "a@x.pl", campaign },
            { id: "l2", userId: "u2", channel: "EMAIL", recipient: "b@x.pl", campaign },
            { id: "l3", userId: "u1", channel: "IN_APP", recipient: "u1", campaign },
        ]);
        db.user.findMany.mockResolvedValue([
            { id: "u1", marketingEmailConsent: true, marketingOptOutAt: null, isArchived: false },
            { id: "u2", marketingEmailConsent: false, marketingOptOutAt: new Date(), isArchived: false },
        ]);
        (sendEmail as any).mockResolvedValue({ success: true, provider: "RESEND", messageId: "em_1" });
        db.notificationCampaign.findMany.mockResolvedValue([{ id: "camp1" }]);
        db.notificationDeliveryLog.count.mockResolvedValueOnce(0).mockResolvedValueOnce(2);
        db.notificationCampaign.updateMany.mockResolvedValue({ count: 1 });

        const out = await processCampaignQueue({ limit: 50 });

        expect(out).toMatchObject({ activated: 1, processed: 3, sent: 2, skipped: 1, failed: 0, finished: ["camp1"] });
        expect(sendEmail).toHaveBeenCalledTimes(1);
        expect((sendEmail as any).mock.calls[0][0].headers).toEqual({
            "List-Unsubscribe": "<https://freshcut.pl/api/unsubscribe/tok_abcdefghijklmnopq>",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        });
        expect(db.notificationDeliveryLog.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "l1" }, data: expect.objectContaining({ status: "SENT", providerMessageId: "em_1" }) }));
        expect(db.notificationDeliveryLog.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "l2" }, data: expect.objectContaining({ status: "SKIPPED" }) }));
        expect(db.notification.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ userId: "u1", type: "PROMOTION" })] });
        expect(db.notificationCampaign.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: "camp1", status: "SENDING" }, data: expect.objectContaining({ status: "SENT", deliveredCount: 2 }) }));
        expect(db.$queryRaw.mock.calls[0][0].join(" ")).toContain("SKIP LOCKED");
    });

    it("kampania z oczekującymi wpisami nie jest domykana", async () => {
        db.$queryRaw.mockResolvedValue([]);
        db.notificationCampaign.findMany.mockResolvedValue([{ id: "camp1" }]);
        db.notificationDeliveryLog.count.mockResolvedValue(120);
        const out = await processCampaignQueue();
        expect(out.finished).toEqual([]);
    });

    it("anulowanie tylko zaplanowanej kampanii; wpisy QUEUED → CANCELLED", async () => {
        db.notificationCampaign.updateMany.mockResolvedValueOnce({ count: 1 });
        expect(await cancelScheduledCampaign("camp1")).toBe(true);
        expect(db.notificationDeliveryLog.updateMany).toHaveBeenCalledWith({ where: { campaignId: "camp1", status: "QUEUED" }, data: { status: "CANCELLED" } });
        db.notificationCampaign.updateMany.mockResolvedValueOnce({ count: 0 });
        expect(await cancelScheduledCampaign("camp2")).toBe(false);
    });
});

describe("Wysyłka kampanii (sendCampaignAction)", () => {
    const input = { preset: "ALL_CONSENTED" as const, channels: ["IN_APP" as const], title: "T", message: "M" };

    it("termin z przeszłości jest odrzucany (nie wysyła „od razu”)", async () => {
        const res = await sendCampaignAction({ ...input, scheduledAt: new Date(Date.now() - 3_600_000).toISOString() });
        expect(res).toEqual({ error: "Wybrany termin wysyłki już minął." });
        expect(db.$queryRaw).not.toHaveBeenCalled();
    });

    it("termin w przyszłości: kampania SCHEDULED, odbiorcy w kolejce, bez wysyłki w akcji", async () => {
        db.user.findMany.mockResolvedValue([]);
        db.notificationCampaign.create = vi.fn().mockResolvedValue({ id: "camp9" });
        const when = new Date(Date.now() + 86_400_000);
        const res = await sendCampaignAction({ ...input, scheduledAt: when.toISOString() });
        expect(res).toMatchObject({ success: true, scheduled: true });
        expect(db.notificationCampaign.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: "SCHEDULED", scheduledAt: when }) });
        expect(db.$queryRaw).not.toHaveBeenCalled();
    });
});
