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

import { POST as resendWebhook } from "@/app/api/webhooks/resend/route";
import { POST as unsubscribePost } from "@/app/api/unsubscribe/[token]/route";
import { NextRequest } from "next/server";
import { createHmac } from "node:crypto";

beforeEach(() => {
    vi.clearAllMocks();
    db.notificationCampaign.updateMany.mockResolvedValue({ count: 0 });
    db.notificationDeliveryLog.updateMany.mockResolvedValue({ count: 0 });
    db.notificationCampaign.findMany.mockResolvedValue([]);
    db.user.findUnique.mockResolvedValue({ unsubscribeToken: "tok_abcdefghijklmnopq" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Webhook Resend i wypisanie jednym kliknięciem", () => {
    const key = Buffer.from("klucz-testowy-webhooka");
    const signed = (body: string) => {
        const ts = String(Math.floor(Date.now() / 1000));
        const sig = createHmac("sha256", key).update(`msg_1.${ts}.${body}`).digest("base64");
        return new NextRequest("https://freshcut.pl/api/webhooks/resend", {
            method: "POST",
            body,
            headers: { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v1,${sig}` },
        });
    };

    it("delivered → DELIVERED bez nadpisania odbicia; bounced → BOUNCED", async () => {
        vi.stubEnv("RESEND_WEBHOOK_SECRET", `whsec_${key.toString("base64")}`);
        db.notificationDeliveryLog.updateMany.mockResolvedValue({ count: 1 });
        const res = await resendWebhook(signed(JSON.stringify({ type: "email.delivered", data: { email_id: "em_1" } })));
        expect(res.status).toBe(200);
        expect(db.notificationDeliveryLog.updateMany).toHaveBeenCalledWith({
            where: { providerMessageId: "em_1", status: { in: ["SENT", "DELIVERED", "QUEUED", "PROCESSING"] } },
            data: { status: "DELIVERED" },
        });
        await resendWebhook(signed(JSON.stringify({ type: "email.bounced", data: { email_id: "em_2", bounce: { type: "Permanent", message: "No mailbox" } } })));
        expect(db.notificationDeliveryLog.updateMany).toHaveBeenLastCalledWith({ where: { providerMessageId: "em_2" }, data: { status: "BOUNCED", error: "Odbicie: Permanent No mailbox" } });
    });

    it("skarga (spam) wypisuje z e-maili marketingowych; zły podpis → 401; brak sekretu → 503", async () => {
        vi.stubEnv("RESEND_WEBHOOK_SECRET", `whsec_${key.toString("base64")}`);
        db.notificationDeliveryLog.updateMany.mockResolvedValue({ count: 1 });
        db.notificationDeliveryLog.findFirst.mockResolvedValue({ userId: "u1" });
        await resendWebhook(signed(JSON.stringify({ type: "email.complained", data: { email_id: "em_3" } })));
        expect(db.user.updateMany).toHaveBeenCalledWith({ where: { id: "u1" }, data: expect.objectContaining({ marketingEmailConsent: false }) });

        const bad = new NextRequest("https://freshcut.pl/api/webhooks/resend", { method: "POST", body: "{}", headers: { "svix-id": "x", "svix-timestamp": String(Math.floor(Date.now() / 1000)), "svix-signature": "v1,AAAA" } });
        expect((await resendWebhook(bad)).status).toBe(401);

        vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
        vi.spyOn(console, "error").mockImplementation(() => {});
        expect((await resendWebhook(signed("{}"))).status).toBe(503);
    });

    it("POST one-click wypisuje token", async () => {
        db.user.updateMany.mockResolvedValue({ count: 1 });
        const res = await unsubscribePost(new NextRequest("https://freshcut.pl/api/unsubscribe/tok_abcdefghijklmnop", { method: "POST" }), { params: Promise.resolve({ token: "tok_abcdefghijklmnop" }) });
        expect(res.status).toBe(200);
        expect(db.user.updateMany).toHaveBeenCalledWith({ where: { unsubscribeToken: "tok_abcdefghijklmnop" }, data: expect.objectContaining({ marketingEmailConsent: false }) });
    });
});
