import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma, recordAuditLog } = vi.hoisted(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock klienta Prisma (dowolne modele)
    const mockPrisma: Record<string, any> = {
        reservation: { findUnique: vi.fn(), updateMany: vi.fn() },
        user: { findUnique: vi.fn(), update: vi.fn() },
        salonSettings: { findUnique: vi.fn() },
        notification: { create: vi.fn() },
        auditLog: { findFirst: vi.fn() },
        $transaction: vi.fn(),
    };
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(mockPrisma));
    return { mockPrisma, recordAuditLog: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog }));

import { recordNoShowIncident, revertNoShowIncident, NO_SHOW_UNDO_WINDOW_MS } from "@/lib/reservations/no-show";

const client = (over: Record<string, unknown> = {}) => ({
    id: "client-1",
    noShowCount: 1,
    noShowBypass: false,
    isBlocked: false,
    lastNoShowAt: new Date("2026-10-01T10:00:00Z"),
    ...over,
});

beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.reservation.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.salonSettings.findUnique.mockResolvedValue({ maxNoShowStrikes: 3, noShowExpirationDays: 60 });
});

describe("recordNoShowIncident — jedna polityka dla kalendarza i fotela", () => {
    it("nalicza ostrzeżenie, zapisuje lastNoShowAt i migawkę stanu w audycie (z wykonawcą)", async () => {
        mockPrisma.reservation.findUnique.mockResolvedValue({ id: "r1", status: "CONFIRMED", internalNotes: null, user: client() });

        const res = await recordNoShowIncident({ reservationId: "r1", adminUserId: "barber-user" });

        expect(res).toMatchObject({ success: true, willBlock: false, isBypassed: false, newCount: 2, maxStrikes: 3 });
        expect(mockPrisma.user.update).toHaveBeenCalledWith({
            where: { id: "client-1" },
            data: { noShowCount: 2, lastNoShowAt: expect.any(Date), isBlocked: false },
        });
        expect(recordAuditLog).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: "barber-user",
                action: "APPOINTMENT_NO_SHOW_RECORDED",
                oldValues: { status: "CONFIRMED", userNoShowCount: 1, userLastNoShowAt: "2026-10-01T10:00:00.000Z", userIsBlocked: false },
                tx: mockPrisma,
            })
        );
    });

    it("idempotencja: wizyta już NO_SHOW → bez drugiego ostrzeżenia", async () => {
        mockPrisma.reservation.findUnique.mockResolvedValue({ id: "r1", status: "NO_SHOW", user: client() });

        const res = await recordNoShowIncident({ reservationId: "r1" });

        expect(res).toMatchObject({ success: true, alreadyRecorded: true });
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
        expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it("idempotencja pod wyścigiem: równoległe oznaczenie zmieniło status → licznik nietknięty", async () => {
        mockPrisma.reservation.findUnique.mockResolvedValue({ id: "r1", status: "CONFIRMED", user: client() });
        mockPrisma.reservation.updateMany.mockResolvedValue({ count: 0 });

        const res = await recordNoShowIncident({ reservationId: "r1" });

        expect(res.alreadyRecorded).toBe(true);
        expect(mockPrisma.user.update).not.toHaveBeenCalled();
        expect(mockPrisma.notification.create).not.toHaveBeenCalled();
    });

    it("zamknięta wizyta (rozliczona) nie dostaje nieobecności", async () => {
        mockPrisma.reservation.findUnique.mockResolvedValue({ id: "r1", status: "COMPLETED", user: client() });
        const res = await recordNoShowIncident({ reservationId: "r1" });
        expect(res.success).toBe(false);
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it("limit: trzecie ostrzeżenie blokuje konto", async () => {
        mockPrisma.reservation.findUnique.mockResolvedValue({ id: "r1", status: "CONFIRMED", user: client({ noShowCount: 2 }) });
        const res = await recordNoShowIncident({ reservationId: "r1" });
        expect(res.willBlock).toBe(true);
        expect(mockPrisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ noShowCount: 3, isBlocked: true }) }));
    });
});

describe("revertNoShowIncident — cofnięcie", () => {
    const now = new Date("2026-10-26T10:10:00Z");
    const incident = (minutesAgo: number, after: Record<string, unknown> = {}) => ({
        id: "a1",
        createdAt: new Date(now.getTime() - minutesAgo * 60_000),
        oldValues: { status: "CONFIRMED", userNoShowCount: 2, userLastNoShowAt: "2026-10-01T10:00:00.000Z", userIsBlocked: false },
        newValues: { status: "NO_SHOW", userNoShowCount: 3, willBlock: true, isBypassed: false, ...after },
    });

    beforeEach(() => {
        mockPrisma.reservation.findUnique.mockResolvedValue({ id: "r1", status: "NO_SHOW", userId: "client-1", startTime: now });
    });

    it("w oknie: status wraca do CONFIRMED, licznik, lastNoShowAt i blokada z migawki", async () => {
        mockPrisma.auditLog.findFirst.mockResolvedValue(incident(5));
        mockPrisma.user.findUnique.mockResolvedValue({ noShowCount: 3, isBlocked: true });

        const res = await revertNoShowIncident({ reservationId: "r1", actorUserId: "barber-user", windowMs: NO_SHOW_UNDO_WINDOW_MS, now });

        expect(res).toEqual({ success: true, strikeReverted: true });
        expect(mockPrisma.reservation.updateMany).toHaveBeenCalledWith({ where: { id: "r1", status: "NO_SHOW" }, data: { status: "CONFIRMED", cancellationReason: null } });
        expect(mockPrisma.user.update).toHaveBeenCalledWith({
            where: { id: "client-1" },
            data: { noShowCount: 2, lastNoShowAt: new Date("2026-10-01T10:00:00.000Z"), isBlocked: false },
        });
        expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ userId: "barber-user", action: "APPOINTMENT_NO_SHOW_REVERTED" }));
    });

    it("po oknie (barber): odmowa bez zmian", async () => {
        mockPrisma.auditLog.findFirst.mockResolvedValue(incident(45));
        const res = await revertNoShowIncident({ reservationId: "r1", actorUserId: "b", windowMs: NO_SHOW_UNDO_WINDOW_MS, now });
        expect(res.success).toBe(false);
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it("licznik zmienił się od incydentu: cofamy sam status, ostrzeżenia nie ruszamy", async () => {
        mockPrisma.auditLog.findFirst.mockResolvedValue(incident(5));
        mockPrisma.user.findUnique.mockResolvedValue({ noShowCount: 0, isBlocked: false });

        const res = await revertNoShowIncident({ reservationId: "r1", actorUserId: "admin", now });

        expect(res).toEqual({ success: true, strikeReverted: false });
        expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it("bypass: ostrzeżenia nie było — cofamy sam status", async () => {
        mockPrisma.auditLog.findFirst.mockResolvedValue(incident(5, { userNoShowCount: 2, isBypassed: true, willBlock: false }));
        mockPrisma.user.findUnique.mockResolvedValue({ noShowCount: 2, isBlocked: false });

        const res = await revertNoShowIncident({ reservationId: "r1", actorUserId: "admin", now });

        expect(res.strikeReverted).toBe(false);
        expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it("wizyta nie jest NO_SHOW → błąd", async () => {
        mockPrisma.reservation.findUnique.mockResolvedValue({ id: "r1", status: "CONFIRMED", userId: "client-1" });
        const res = await revertNoShowIncident({ reservationId: "r1", actorUserId: "admin", now });
        expect(res.success).toBe(false);
    });
});
