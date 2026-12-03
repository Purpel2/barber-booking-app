import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { canTransition, countTimeOffDays, rangesOverlap, validateTimeOffRange, TIME_OFF_MAX_DAYS } from "@/lib/staff/time-off";

describe("Walidacja wniosków urlopowych", () => {
    it("odrzuca przeszłość, odwrócony zakres i zbyt długi wniosek", () => {
        expect(validateTimeOffRange("2026-11-20", "2026-11-22", "2026-11-25")).toMatch(/przyszłych/);
        expect(validateTimeOffRange("2026-12-05", "2026-12-01", "2026-11-25")).toMatch(/wcześniejsza/);
        expect(validateTimeOffRange("2026-12-01", "2027-03-01", "2026-11-25")).toMatch(String(TIME_OFF_MAX_DAYS));
        expect(validateTimeOffRange("2026-12-01", "2026-12-07", "2026-11-25")).toBeNull();
        expect(validateTimeOffRange("x", "2026-12-07", "2026-11-25")).toMatch(/daty/);
    });
    it("liczy dni włącznie, także przez zmianę czasu i przełom roku", () => {
        expect(countTimeOffDays("2026-12-30", "2027-01-02")).toBe(4);
        expect(countTimeOffDays("2027-03-27", "2027-03-29")).toBe(3);
        expect(countTimeOffDays("2026-12-01", "2026-12-01")).toBe(1);
    });
    it("wykrywa nakładanie i dopuszcza tylko przejścia z PENDING", () => {
        expect(rangesOverlap({ startDate: "2026-12-01", endDate: "2026-12-05" }, { startDate: "2026-12-05", endDate: "2026-12-09" })).toBe(true);
        expect(rangesOverlap({ startDate: "2026-12-01", endDate: "2026-12-04" }, { startDate: "2026-12-05", endDate: "2026-12-09" })).toBe(false);
        expect(canTransition("PENDING", "APPROVED")).toBe(true);
        expect(canTransition("APPROVED", "REJECTED")).toBe(false);
        expect(canTransition("REJECTED", "APPROVED")).toBe(false);
    });
});
