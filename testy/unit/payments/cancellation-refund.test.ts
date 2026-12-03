/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { updateMany: vi.fn(), findUnique: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
        userSubscription: { updateMany: vi.fn(), findUnique: vi.fn() },
        transaction: { updateMany: vi.fn(), findFirst: vi.fn() },
        timeOffRequest: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn(), findMany: vi.fn(), create: vi.fn() },
        notification: { create: vi.fn(), createMany: vi.fn() },
        reservation: { findMany: vi.fn() },
        auditLog: { create: vi.fn() },
    };
    db.$transaction = vi.fn(async () => {
        throw new Error("lock timeout");
    });
    const admin = { id: "admin_1", role: "ADMIN", fullName: "Admin", customPermissions: [] };
    const supabase = { auth: { getUser: vi.fn() } };
    const portalCreate = vi.fn();
    const exceptions = { preview: vi.fn(), save: vi.fn() };
    return { db, admin, supabase, portalCreate, exceptions };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn(async () => h.supabase) }));
vi.mock("@/lib/stripe", () => ({ stripe: { billingPortal: { sessions: { create: h.portalCreate } }, refunds: { create: vi.fn() } } }));
vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn(async () => h.admin),
    assertStaffOrAdmin: vi.fn(async () => h.admin),
    assertAdmin: vi.fn(async () => h.admin),
}));
vi.mock("@/app/admin/staff/exception-actions", () => ({
    previewScheduleExceptionAction: h.exceptions.preview,
    saveScheduleExceptionAction: h.exceptions.save,
}));

import { refundOnlineCancellation } from "@/lib/finance/refund-core";

beforeEach(() => {
    vi.clearAllMocks();
    h.db.user.findMany.mockResolvedValue([]);
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
});

describe("Automatyczny zwrot przy odwołaniu", () => {
    it("brak płatności online → NONE (bez zwrotu i alertu)", async () => {
        h.db.transaction.findFirst.mockResolvedValue(null);
        expect(await refundOnlineCancellation({ reservationId: "r1", reason: "x", actorUserId: null })).toEqual({ status: "NONE" });
    });
    it("płatność już w całości zwrócona → NONE", async () => {
        h.db.transaction.findFirst.mockResolvedValue({ id: "t1", totalAmount: 120, refunds: [{ totalAmount: -120 }] });
        expect(await refundOnlineCancellation({ reservationId: "r1", reason: "x", actorUserId: null })).toEqual({ status: "NONE" });
    });
    it("błąd zwrotu nie przerywa odwołania: FAILED + alert dla finansów", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        h.db.transaction.findFirst.mockResolvedValue({ id: "t1", totalAmount: 120, refunds: [] });
        h.db.user.findMany.mockResolvedValue([{ id: "fin_1" }]);
        const res = await refundOnlineCancellation({ reservationId: "res_abcdef", reason: "x", actorUserId: null });
        expect(res).toMatchObject({ status: "FAILED", amount: 120 });
        expect(h.db.notification.createMany).toHaveBeenCalledWith({
            data: [expect.objectContaining({ userId: "fin_1", title: expect.stringContaining("NIEUDANY") })],
        });
    });
});
