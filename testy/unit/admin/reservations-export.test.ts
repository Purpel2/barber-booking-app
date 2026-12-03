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

import { exportReservationsCsvAction } from "@/app/admin/reservations/export-actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.db.user.findMany.mockResolvedValue([]);
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
});

describe("Eksport CSV rezerwacji", () => {
    it("eksportuje przefiltrowany zakres i zapisuje DATA_EXPORTED w audycie", async () => {
        h.db.reservation.findMany.mockResolvedValue([
            {
                id: "res_1",
                startTime: new Date("2026-12-01T09:00:00Z"),
                endTime: new Date("2026-12-01T09:45:00Z"),
                status: "CANCELLED",
                paymentStatus: "REFUNDED",
                paymentMethod: "ONLINE",
                totalPrice: 120,
                createdAt: new Date("2026-11-20T10:00:00Z"),
                cancellationReason: "Choroba",
                user: { fullName: "Jan Nowak", email: "jan@example.pl", phonePrefix: "+48", phoneBody: "600100200" },
                barber: { name: "Kuba" },
                services: [{ service: { name: "Strzyżenie" } }],
            },
        ]);
        const res = await exportReservationsCsvAction({ status: "CANCELLED", from: "2026-12-01", to: "2026-12-31" });
        expect(res.filename).toBe("rezerwacje-2026-12-01_2026-12-31");
        expect(res.rows?.[0]).toEqual(expect.arrayContaining(["res_1", "Anulowana", "Zwrócona", "Online", 120, "Jan Nowak", "Kuba", "Strzyżenie", "Choroba"]));
        expect(h.db.reservation.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: "CANCELLED" }) }));
        expect(h.db.auditLog.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ action: "DATA_EXPORTED", entity: "Reservation", entityId: "rezerwacje-2026-12-01_2026-12-31" }),
        });
    });
});
