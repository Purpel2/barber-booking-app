import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
    user: { findMany: vi.fn() },
    reservation: { findMany: vi.fn() },
    transaction: { findMany: vi.fn() },
    barber: { findMany: vi.fn() },
    service: { findMany: vi.fn() },
    promotion: { findMany: vi.fn() },
    membershipPlan: { findMany: vi.fn() },
    staffRole: { findMany: vi.fn() },
    userSubscription: { findMany: vi.fn() },
    review: { findMany: vi.fn() },
    contactInquiry: { findMany: vi.fn() },
    timeOffRequest: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { auditLabelKey, formatVisitWhen, resolveAuditEntityLabels, userEntityLabel } from "@/lib/admin/audit-entity-labels";

describe("Czytelne etykiety obiektów w dzienniku zdarzeń", () => {
    beforeEach(() => {
        for (const m of Object.values(db)) m.findMany.mockReset().mockResolvedValue([]);
    });
    it("klient / pracownik / konto usunięte", () => {
        expect(userEntityLabel({ fullName: "Jan Kowalski", role: "USER" })).toBe("Klient: Jan Kowalski");
        expect(userEntityLabel({ fullName: "Kuba", role: "STAFF" })).toBe("Pracownik: Kuba");
        expect(userEntityLabel({ fullName: "X", role: "USER", deletedAt: new Date() })).toBe("Konto usunięte");
    });
    it("termin wizyty w strefie Warszawy", () => {
        expect(formatVisitWhen(new Date("2026-11-25T13:30:00Z"))).toBe("25.11 14:30");
    });
    it("jedno zapytanie na typ; brak wiersza → „… usunięte (#id)”; nieznane typy pomijane", async () => {
        db.user.findMany.mockResolvedValue([{ id: "u1", fullName: "Jan Kowalski", role: "USER", deletedAt: null }]);
        db.reservation.findMany.mockResolvedValue([{ id: "r1", startTime: new Date("2026-11-25T13:30:00Z"), user: { fullName: "Jan Kowalski" } }]);
        db.transaction.findMany.mockResolvedValue([{ id: "t1", number: "TRX-2026-0042" }]);
        const labels = await resolveAuditEntityLabels([
            { entity: "User", entityId: "u1" },
            { entity: "User", entityId: "u1" },
            { entity: "User", entityId: "6286e800abcdef12" },
            { entity: "Reservation", entityId: "r1" },
            { entity: "Transaction", entityId: "TRX-2026-0042" },
            { entity: "SalonSettings", entityId: "default" },
        ]);
        expect(db.user.findMany).toHaveBeenCalledTimes(1);
        expect(labels.get(auditLabelKey("User", "u1"))).toBe("Klient: Jan Kowalski");
        expect(labels.get(auditLabelKey("User", "6286e800abcdef12"))).toBe("Konto usunięte (#abcdef12)");
        expect(labels.get(auditLabelKey("Reservation", "r1"))).toBe("Wizyta 25.11 14:30 · Jan Kowalski");
        expect(labels.get(auditLabelKey("Transaction", "TRX-2026-0042"))).toBe("Transakcja TRX-2026-0042");
        expect(labels.has(auditLabelKey("SalonSettings", "default"))).toBe(false);
        expect(db.service.findMany).not.toHaveBeenCalled();
    });
});
