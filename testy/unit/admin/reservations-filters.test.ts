import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { resolveReservationsFilter, reservationsWhere } from "@/lib/admin/reservations-query";

describe("Filtry rejestru rezerwacji", () => {
    it("domyślny zakres −7/+30 dni, odwrócony zakres zamieniany, limit 366 dni", () => {
        expect(resolveReservationsFilter({}, "2026-11-25")).toMatchObject({ from: "2026-11-18", to: "2026-12-25", status: "ALL", paymentStatus: "ALL", barberId: "ALL" });
        expect(resolveReservationsFilter({ from: "2026-12-10", to: "2026-12-01" }, "2026-11-25")).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
        expect(resolveReservationsFilter({ from: "2026-01-01", to: "2028-01-01" }, "2026-11-25").to).toBe("2027-01-01");
    });
    it("odrzuca nieznane statusy zamiast przekazywać je do Prisma", () => {
        const f = resolveReservationsFilter({ status: "HACK" as never, paymentStatus: "PAID" }, "2026-11-25");
        expect(f.status).toBe("ALL");
        expect(f.paymentStatus).toBe("PAID");
    });
    it("buduje where z filtrami i wyszukiwaniem po telefonie", () => {
        const where = reservationsWhere(resolveReservationsFilter({ status: "CANCELLED", barberId: "b1", search: "600 100" }, "2026-11-25"));
        expect(where).toMatchObject({ status: "CANCELLED", barberId: "b1" });
        expect(JSON.stringify(where.OR)).toContain("600100");
        expect(where.startTime).toEqual({ gte: expect.any(Date), lt: expect.any(Date) });
    });
});
