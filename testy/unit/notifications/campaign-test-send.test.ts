/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { findUnique: vi.fn(), findMany: vi.fn() },
        notification: { create: vi.fn() },
        contactInquiry: { findMany: vi.fn() },
        reservation: { findMany: vi.fn() },
    };
    return { db, sendEmail: vi.fn(), schedule: vi.fn(), blocked: vi.fn(), actor: { id: "u_admin", role: "ADMIN", customPermissions: [] as string[] } };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/marketing/campaign-queue", () => ({ cancelScheduledCampaign: vi.fn(), enqueueCampaign: vi.fn(), processCampaignQueue: vi.fn() }));
vi.mock("@/lib/marketing/audiences", () => ({ canReceive: vi.fn(), loadAudience: vi.fn() }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/staff/schedules", async (orig) => ({ ...(await orig<any>()), getBarberDailySchedule: h.schedule }));
vi.mock("@/lib/calendar/blocked-slots", async (orig) => ({ ...(await orig<any>()), getBlockedRangesForTarget: h.blocked }));

import { sendCampaignTestAction } from "@/app/admin/communications/campaign-actions";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("„Wyślij test do mnie”", () => {
    it("powiadomienie [TEST] tylko do administratora, e-mail gdy wybrany kanał EMAIL", async () => {
        h.db.user.findUnique.mockResolvedValue({ email: "admin@salon.test" });
        h.sendEmail.mockResolvedValue({ success: true });
        const res = await sendCampaignTestAction({ title: "Zima", message: "-20% <b>", channels: ["IN_APP", "EMAIL"] as any });
        expect(res).toEqual({ success: true, inApp: true, email: "admin@salon.test" });
        expect(h.db.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: "u_admin", title: "[TEST] Zima" }) });
        expect(h.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "admin@salon.test", subject: "[TEST] Zima", html: expect.stringContaining("&lt;b&gt;") }));
    });
    it("bez EMAIL nie wysyła e-maila; pusta treść = błąd", async () => {
        h.db.user.findUnique.mockResolvedValue({ email: "admin@salon.test" });
        expect((await sendCampaignTestAction({ title: "A", message: "B", channels: ["IN_APP"] as any })).email).toBeNull();
        expect(h.sendEmail).not.toHaveBeenCalled();
        expect((await sendCampaignTestAction({ title: " ", message: "B", channels: [] as any })).error).toBeTruthy();
    });
});
