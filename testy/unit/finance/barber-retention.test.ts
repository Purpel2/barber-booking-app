import { describe, it, expect } from "vitest";
import { computeBarberRetention, type RetentionVisit } from "@/lib/admin/retention-metrics";

const d = (iso: string) => new Date(iso);

describe("Retencja klientów barbera", () => {
    const now = d("2026-11-22T12:00:00Z");
    const v = (p: Partial<RetentionVisit>): RetentionVisit => ({ id: "x", userId: "u1", barberId: "b1", startTime: d("2026-09-01T10:00:00Z"), endTime: d("2026-09-01T10:45:00Z"), createdAt: d("2026-08-20T10:00:00Z"), status: "COMPLETED", ...p });

    it("rebook ≤ 24 h po wizycie, powrót ≤ 6 tyg., no-show", () => {
        const visits = [
            v({ id: "v1" }),
            v({ id: "v2", userId: "u2", startTime: d("2026-09-02T10:00:00Z"), endTime: d("2026-09-02T10:30:00Z") }),
            v({ id: "v3", userId: "u3", status: "NO_SHOW" }),
        ];
        const followUps = [
            ...visits,
            v({ id: "n1", startTime: d("2026-10-01T10:00:00Z"), createdAt: d("2026-09-01T11:00:00Z") }),
            v({ id: "n2", userId: "u2", startTime: d("2026-11-10T10:00:00Z"), createdAt: d("2026-11-01T10:00:00Z") }),
        ];
        const [b] = computeBarberRetention(visits, followUps, now);
        expect(b.completed).toBe(2);
        expect(b.rebooked).toBe(1);
        expect(b.rebookRate).toBe(50);
        expect(b.returned).toBe(1);
        expect(b.returnEligible).toBe(2);
        expect(b.noShowRate).toBeCloseTo(33.3, 1);
    });
});
