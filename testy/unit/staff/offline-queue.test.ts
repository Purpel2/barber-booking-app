import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { backoffDelay, isNetworkError, mergeQueue } from "@/app/staff/_lib/action-queue";

afterEach(() => vi.restoreAllMocks());

describe("Kolejka akcji stanowiska bez sieci", () => {
    it("scalanie: ostatnia akcja danego rodzaju per wizyta wygrywa", () => {
        const a = { id: "1", attempts: 1, action: { kind: "status" as const, reservationId: "r1", status: "IN_PROGRESS" as const, at: "t1" } };
        const b = { id: "2", attempts: 1, action: { kind: "status" as const, reservationId: "r1", status: "CONFIRMED" as const, at: "t2" } };
        const n = { id: "3", attempts: 1, action: { kind: "note" as const, reservationId: "r1", note: "x", at: "t3" } };
        expect(mergeQueue(mergeQueue([a], n), b).map((q) => q.id)).toEqual(["3", "2"]);
    });
    it("odstęp wykładniczy z limitem i rozpoznanie błędu sieci", () => {
        expect([1, 2, 3, 10].map(backoffDelay)).toEqual([2000, 4000, 8000, 60000]);
        expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
        expect(isNetworkError(new Error("Brak uprawnień"))).toBe(false);
    });
});
