/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        reservation: { findFirst: vi.fn(), updateMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
        user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        salonSettings: { findUnique: vi.fn() },
        notification: { create: vi.fn().mockResolvedValue({}) },
        auditLog: { create: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    };
    db.$transaction = vi.fn(async (cb: any) => cb(db));
    const supabase = { auth: { getUser: vi.fn() } };
    const refund = vi.fn();
    const notifyEvent = vi.fn();
    return { db, supabase, refund, notifyEvent };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn(async () => h.supabase) }));
vi.mock("@/lib/stripe", () => ({ stripe: { refunds: { create: vi.fn() } } }));
vi.mock("@/lib/finance/refund-core", () => ({ refundOnlineCancellation: h.refund }));
vi.mock("@/lib/notifications/events", () => ({ notifyEvent: h.notifyEvent }));
vi.mock("@/lib/membership/subscription-benefits", () => ({ revertSubscriptionUsage: vi.fn(), getSubscriptionBenefitBalance: vi.fn() }));
vi.mock("@/lib/waitlist", () => ({ notifyWaitlistOnSlotFreed: vi.fn() }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => ({ id: "admin_1", role: "ADMIN" })) }));

import { adjustStrikesAction } from "@/app/admin/users/strike-actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    h.db.salonSettings.findUnique.mockResolvedValue({ minCancelHours: 1, maxNoShowStrikes: 3, autoUnblockOnClear: true });
    h.db.reservation.updateMany.mockResolvedValue({ count: 1 });
    h.refund.mockResolvedValue({ status: "REFUNDED", amount: 120 });
});

describe("Korekta ostrzeżeń (adjustStrikesAction)", () => {
    it("wymaga powodu", async () => {
        expect(await adjustStrikesAction("u1", "REMOVE", " ")).toEqual({ error: expect.stringMatching(/powód/i) });
    });
    it("usunięcie poniżej limitu odblokowuje i zapisuje audyt z powodem (warunkowo względem licznika)", async () => {
        h.db.user.findUnique.mockResolvedValue({ noShowCount: 3, isBlocked: true, lastNoShowAt: new Date() });
        h.db.user.updateMany.mockResolvedValue({ count: 1 });
        const res = await adjustStrikesAction("u1", "REMOVE", "Klient wyjaśnił telefonicznie");
        expect(res).toEqual({ success: true, count: 2, isBlocked: false });
        expect(h.db.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "u1", noShowCount: 3 }, data: expect.objectContaining({ noShowCount: 2, isBlocked: false }) }));
        expect(h.db.auditLog.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ action: "NO_SHOW_STRIKE_REMOVED", reason: "Klient wyjaśnił telefonicznie", entity: "User", entityId: "u1" }),
        });
    });
    it("równoległa zmiana licznika → konflikt bez nadpisania", async () => {
        h.db.user.findUnique.mockResolvedValue({ noShowCount: 1, isBlocked: false, lastNoShowAt: null });
        h.db.user.updateMany.mockResolvedValue({ count: 0 });
        expect(await adjustStrikesAction("u1", "ADD", "Spóźnienie 40 min")).toEqual({ error: expect.stringMatching(/w międzyczasie/) });
        expect(h.db.auditLog.create).not.toHaveBeenCalled();
    });
});
