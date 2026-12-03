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

import { matchInquiriesToClients, phoneKey } from "@/lib/clients/inquiry-match";
import { getInboxAction } from "@/app/admin/communications/inbox-actions";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Dopasowanie wiadomości do konta klienta", () => {
    const users = [
        { id: "u1", fullName: "Jan Kowalski", email: "Jan@Example.com", phoneBody: "600100200", isGuest: false },
        { id: "g1", fullName: "Gość", email: null, phoneBody: "600100200", isGuest: true },
        { id: "g2", fullName: "Gość 2", email: null, phoneBody: "700800900", isGuest: true },
        { id: "a1", fullName: "Anna A", email: null, phoneBody: "511222333", isGuest: false },
        { id: "a2", fullName: "Anna B", email: null, phoneBody: "511222333", isGuest: false },
    ];
    it("e-mail bez wielkości liter; telefon po 9 ostatnich cyfrach; konto pełne przed gościem", () => {
        const m = matchInquiriesToClients(
            [
                { id: "i1", email: "jan@example.com", phone: null },
                { id: "i2", email: "x@y.pl", phone: "+48 600-100-200" },
                { id: "i3", email: "z@y.pl", phone: "700 800 900" },
                { id: "i4", email: "q@y.pl", phone: "511222333" },
                { id: "i5", email: "q@y.pl", phone: "123" },
            ],
            users
        );
        expect(m.get("i1")).toEqual({ id: "u1", fullName: "Jan Kowalski" });
        expect(m.get("i2")?.id).toBe("u1");
        expect(m.get("i3")?.id).toBe("g2");
        expect(m.has("i4")).toBe(false);
        expect(m.has("i5")).toBe(false);
        expect(phoneKey("12345678")).toBeNull();
    });
    it("getInboxAction zwraca matchedClient i pyta o konta jednym zapytaniem", async () => {
        h.db.contactInquiry.findMany.mockResolvedValue([
            { id: "i1", name: "Jan", email: "JAN@example.com", phone: null, subject: "S", message: "M", reply: "R", status: "ANSWERED", createdAt: new Date("2026-11-20T10:00:00Z"), repliedAt: new Date("2026-11-21T10:00:00Z") },
            { id: "i2", name: "Ktoś", email: "nikt@x.pl", phone: null, subject: "S", message: "M", reply: null, status: "NEW", createdAt: new Date("2026-11-22T10:00:00Z"), repliedAt: null },
        ]);
        h.db.user.findMany.mockResolvedValue([users[0]]);
        const items = await getInboxAction();
        expect(h.db.user.findMany).toHaveBeenCalledTimes(1);
        expect(h.db.user.findMany.mock.calls[0][0].where).toMatchObject({ deletedAt: null, role: "USER" });
        expect(items[0].matchedClient).toEqual({ id: "u1", fullName: "Jan Kowalski" });
        expect(items[0].repliedAt).toBe("2026-11-21T10:00:00.000Z");
        expect(items[1].matchedClient).toBeNull();
    });
});
