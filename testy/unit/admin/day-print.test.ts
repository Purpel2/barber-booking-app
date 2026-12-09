import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { buildDayPrint, printablePayment, printablePhone, type DayPrintRow } from "@/lib/admin/day-print";

function row(over: Partial<DayPrintRow> & Pick<DayPrintRow, "id" | "startTime">): DayPrintRow {
    return {
        endTime: new Date(over.startTime.getTime() + 30 * 60_000),
        status: "CONFIRMED",
        paymentStatus: "PENDING",
        totalPrice: 80,
        internalNotes: null,
        vipCovered: false,
        barber: { id: "b1", name: "Mateusz" },
        client: { fullName: "Jan Kowalski", phonePrefix: "+48", phoneBody: "600100200" },
        serviceNames: ["Strzyżenie"],
        ...over,
    };
}

describe("plan dnia do druku", () => {
    it("grupuje po barberach alfabetycznie, sortuje godziny i pomija anulowane", () => {
        const groups = buildDayPrint([
            row({ id: "r2", startTime: new Date("2026-12-09T11:00:00Z") }),
            row({ id: "r1", startTime: new Date("2026-12-09T09:00:00Z") }),
            row({ id: "r3", startTime: new Date("2026-12-09T10:00:00Z"), barber: { id: "b2", name: "Adam" } }),
            row({ id: "rx", startTime: new Date("2026-12-09T12:00:00Z"), status: "CANCELLED" }),
        ]);
        expect(groups.map((g) => g.barberName)).toEqual(["Adam", "Mateusz"]);
        expect(groups[1].visits.map((v) => v.id)).toEqual(["r1", "r2"]);
        expect(groups[1].visits[0].time).toBe("10:00");
    });

    it("formatuje telefon i ukrywa numery zastępcze", () => {
        expect(printablePhone("+48", "600100200")).toBe("+48 600 100 200");
        expect(printablePhone(null, "000000000")).toBeNull();
        expect(printablePhone(null, null)).toBeNull();
    });

    it("opisuje stan płatności", () => {
        expect(printablePayment({ vipCovered: true, paymentStatus: "PENDING", totalPrice: 0 })).toBe("VIP");
        expect(printablePayment({ vipCovered: false, paymentStatus: "PAID", totalPrice: 80 })).toBe("Opłacona");
        expect(printablePayment({ vipCovered: false, paymentStatus: "PENDING", totalPrice: 80 })).toMatch(/^Do zapłaty 80/);
    });
});
