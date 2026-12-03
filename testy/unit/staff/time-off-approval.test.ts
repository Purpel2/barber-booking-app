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

import { approveTimeOffAction, previewTimeOffAction, rejectTimeOffAction } from "@/app/admin/staff/time-off-actions";

const pendingRequest = {
    id: "tor_1",
    barberId: "b1",
    startDate: "2026-12-01",
    endDate: "2026-12-03",
    reason: "Wyjazd",
    status: "PENDING",
    barber: { name: "Kuba", userId: "u_barber" },
};

beforeEach(() => {
    vi.clearAllMocks();
    h.db.user.findMany.mockResolvedValue([]);
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
});

describe("Akceptacja wniosków urlopowych", () => {
    it("podgląd kolizji używa przepływu wyjątków (Nieobecność)", async () => {
        h.db.timeOffRequest.findUnique.mockResolvedValue(pendingRequest);
        h.exceptions.preview.mockResolvedValue({ collisions: [{ reservationId: "r1" }] });
        expect(await previewTimeOffAction("tor_1")).toEqual({ collisions: [{ reservationId: "r1" }] });
        expect(h.exceptions.preview).toHaveBeenCalledWith(expect.objectContaining({ barberId: "b1", type: "ABSENCE", startDate: "2026-12-01", endDate: "2026-12-03" }));
    });
    it("akceptacja: zapis nieobecności, dayOffId, powiadomienie barbera, audyt", async () => {
        h.db.timeOffRequest.findUnique.mockResolvedValue(pendingRequest);
        h.db.timeOffRequest.updateMany.mockResolvedValue({ count: 1 });
        h.exceptions.save.mockResolvedValue({ success: true, entityId: "dayoff_1", collisions: [] });
        h.db.user.findUnique.mockResolvedValueOnce({ email: null, staffSettings: null, isArchived: false });
        const res = await approveTimeOffAction("tor_1", "Udanego wyjazdu");
        expect(res).toEqual({ success: true, collisions: [] });
        expect(h.db.timeOffRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "tor_1", status: "PENDING" }, data: expect.objectContaining({ status: "APPROVED" }) }));
        expect(h.db.timeOffRequest.update).toHaveBeenCalledWith({ where: { id: "tor_1" }, data: { dayOffId: "dayoff_1" } });
        expect(h.db.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: "u_barber", title: "Wniosek urlopowy zaakceptowany" }) });
        expect(h.db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "TIME_OFF_APPROVED", entityId: "tor_1" }) });
    });
    it("nieudany zapis grafiku przywraca PENDING", async () => {
        h.db.timeOffRequest.findUnique.mockResolvedValue(pendingRequest);
        h.db.timeOffRequest.updateMany.mockResolvedValue({ count: 1 });
        h.exceptions.save.mockResolvedValue({ error: "Nie udało się zapisać wyjątku w grafiku." });
        expect(await approveTimeOffAction("tor_1")).toEqual({ error: "Nie udało się zapisać wyjątku w grafiku." });
        expect(h.db.timeOffRequest.update).toHaveBeenCalledWith({ where: { id: "tor_1" }, data: expect.objectContaining({ status: "PENDING", reviewedById: null }) });
        expect(h.db.notification.create).not.toHaveBeenCalled();
    });
    it("podwójna akceptacja jest odrzucana bez zapisu grafiku", async () => {
        h.db.timeOffRequest.findUnique.mockResolvedValue({ ...pendingRequest, status: "APPROVED" });
        expect(await approveTimeOffAction("tor_1")).toEqual({ error: expect.stringContaining("rozpatrzony") });
        expect(h.exceptions.save).not.toHaveBeenCalled();
    });
    it("odrzucenie wymaga powodu i powiadamia barbera", async () => {
        expect(await rejectTimeOffAction("tor_1", " ")).toEqual({ error: expect.stringContaining("powód") });
        h.db.timeOffRequest.findUnique.mockResolvedValue(pendingRequest);
        h.db.timeOffRequest.updateMany.mockResolvedValue({ count: 1 });
        h.db.user.findUnique.mockResolvedValueOnce({ email: null, staffSettings: null, isArchived: false });
        expect(await rejectTimeOffAction("tor_1", "Pełny grafik w grudniu")).toEqual({ success: true });
        expect(h.db.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ title: "Wniosek urlopowy odrzucony", message: expect.stringContaining("Pełny grafik") }) });
    });
});
