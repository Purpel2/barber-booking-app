/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        reservation: { findUnique: vi.fn(), update: vi.fn() },
        reservationService: { update: vi.fn() },
        subscriptionUsage: { create: vi.fn(), deleteMany: vi.fn() },
        userSubscription: { findFirst: vi.fn() },
        contactInquiry: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        inquiryMessage: { create: vi.fn() },
        user: { findUnique: vi.fn() },
    };
    db.$executeRaw = vi.fn(async () => 1);
    db.$transaction = vi.fn(async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(db)));
    return { db, actor: { current: { id: "u_admin", role: "ADMIN", customPermissions: [] } as any }, audit: vi.fn(), authUser: { current: { id: "u1" } as { id: string } | null }, rate: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor.current) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/locks", async (orig) => ({ ...(await orig<any>()), withAdvisoryLock: async (_k: string, fn: any) => fn(h.db) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.authUser.current } }) } }) }));
vi.mock("@/lib/security/rate-limit", () => ({ consumeRateLimit: h.rate, rateLimitKey: (...p: string[]) => p.join(":") }));

import { nextInquiryStatus, hasUnreadSalonReply, validateInquiryBody } from "@/lib/support/inquiry-status";
import { closeMyTicketAction, getMyTicketsAction, replyToMyTicketAction } from "@/app/(site)/profile/notifications/ticket-actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.authUser.current = { id: "u1" };
    h.actor.current = { id: "u_admin", role: "ADMIN", customPermissions: [] };
});

describe("Zgłoszenia: statusy i akcje klienta", () => {
    it("dopisanie przez klienta zawsze wraca do salonu (także po zamknięciu); odpowiedź salonu czeka na klienta", () => {
        expect(nextInquiryStatus("CLOSED", "CLIENT_MESSAGE")).toBe("NEW");
        expect(nextInquiryStatus("NEW", "SALON_REPLY")).toBe("ANSWERED");
        expect(nextInquiryStatus("ANSWERED", "CLOSE")).toBe("CLOSED");
        expect(nextInquiryStatus("ARCHIVED", "RESTORE", "SALON")).toBe("ANSWERED");
        expect(nextInquiryStatus("ARCHIVED", "RESTORE", "CLIENT")).toBe("NEW");
    });
    it("nieprzeczytana odpowiedź salonu i walidacja treści", () => {
        const msgs = [{ authorRole: "SALON", createdAt: "2026-11-27T10:00:00Z" }];
        expect(hasUnreadSalonReply(msgs, null)).toBe(true);
        expect(hasUnreadSalonReply(msgs, "2026-11-27T11:00:00Z")).toBe(false);
        expect(hasUnreadSalonReply([{ authorRole: "CLIENT", createdAt: "2026-11-27T10:00:00Z" }], null)).toBe(false);
        expect("error" in validateInquiryBody(" ")).toBe(true);
        expect("error" in validateInquiryBody("x".repeat(2001))).toBe(true);
    });
    it("getMyTicketsAction: przypina dawne zgłoszenia z e-maila konta; pierwsza wiadomość na początku wątku", async () => {
        h.db.user.findUnique.mockResolvedValue({ id: "u1", email: "jan@x.pl", deletedAt: null });
        h.db.contactInquiry.findMany.mockResolvedValue([
            {
                id: "i1",
                subject: "Voucher",
                message: "Czy są vouchery?",
                status: "ANSWERED",
                createdAt: new Date("2026-11-20T10:00:00Z"),
                updatedAt: new Date("2026-11-21T10:00:00Z"),
                closedBy: null,
                clientLastReadAt: null,
                messages: [{ id: "m1", authorRole: "SALON", body: "Tak", createdAt: new Date("2026-11-21T10:00:00Z") }],
            },
        ]);
        const t = await getMyTicketsAction();
        expect(h.db.contactInquiry.updateMany).toHaveBeenCalledWith({ where: { userId: null, email: { equals: "jan@x.pl", mode: "insensitive" } }, data: { userId: "u1" } });
        expect(t[0]).toMatchObject({ id: "i1", status: "ANSWERED", unread: true });
        expect(t[0].messages.map((m) => m.authorRole)).toEqual(["CLIENT", "SALON"]);
    });
    it("replyToMyTicketAction: tylko własne zgłoszenie; zamknięta sprawa wraca jako NEW", async () => {
        h.db.user.findUnique.mockResolvedValue({ id: "u1", email: "jan@x.pl", deletedAt: null });
        h.db.contactInquiry.findFirst.mockResolvedValue(null);
        expect((await replyToMyTicketAction("cudze", "Halo, jeszcze pytanie")).error).toBe("Nie znaleziono zgłoszenia.");
        expect(h.db.contactInquiry.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "cudze", userId: "u1" } }));

        h.db.contactInquiry.findFirst.mockResolvedValue({ id: "i1", status: "CLOSED" });
        expect(await replyToMyTicketAction("i1", "Jeszcze jedno pytanie")).toEqual({ success: true });
        expect(h.db.inquiryMessage.create).toHaveBeenCalledWith({ data: expect.objectContaining({ inquiryId: "i1", authorRole: "CLIENT", authorId: "u1", body: "Jeszcze jedno pytanie" }) });
        expect(h.db.contactInquiry.update).toHaveBeenCalledWith({ where: { id: "i1" }, data: expect.objectContaining({ status: "NEW", closedAt: null, closedBy: null }) });
    });
    it("closeMyTicketAction: zamyka jako klient; niezalogowany – odmowa", async () => {
        h.db.user.findUnique.mockResolvedValue({ id: "u1", email: null, deletedAt: null });
        h.db.contactInquiry.findFirst.mockResolvedValue({ id: "i1", status: "ANSWERED" });
        expect(await closeMyTicketAction("i1")).toEqual({ success: true });
        expect(h.db.contactInquiry.update).toHaveBeenCalledWith({ where: { id: "i1" }, data: expect.objectContaining({ status: "CLOSED", closedBy: "CLIENT" }) });
        h.authUser.current = null;
        expect((await closeMyTicketAction("i1")).error).toMatch(/Zaloguj/);
    });
});
