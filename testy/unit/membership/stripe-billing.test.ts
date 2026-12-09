import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { mapStripeStatus, resolveEntitledPlan, usagePeriodStart } from "@/lib/membership/billing";

describe("Okres rozliczeniowy Stripe", () => {
    it("mapowanie statusów", () => {
        expect(mapStripeStatus("active", false)).toBe("ACTIVE");
        expect(mapStripeStatus("past_due", false)).toBe("ACTIVE");
        expect(mapStripeStatus("active", true)).toBe("PAUSED");
        expect(mapStripeStatus("canceled", false)).toBe("CANCELED");
        expect(mapStripeStatus("unpaid", false)).toBe("EXPIRED");
        expect(mapStripeStatus("incomplete", false)).toBe("EXPIRED");
    });
    it("limit liczony od początku bieżącego okresu (reset co okres)", () => {
        const start = new Date("2026-11-01T00:00:00Z");
        expect(usagePeriodStart({ currentPeriodStart: start, expiresAt: new Date("2026-12-01T00:00:00Z") })).toEqual(start);
        expect(usagePeriodStart({ currentPeriodStart: null, expiresAt: new Date("2026-12-01T00:00:00Z") })).toEqual(new Date("2026-11-01T00:00:00Z"));
    });
});

describe("Zmiana pakietu od następnego okresu", () => {
    const from = 1_767_744_000;

    it("przed końcem okresu obowiązuje obecny pakiet, zaplanowany czeka", () => {
        expect(resolveEntitledPlan({ planId: "basic", pendingPlanId: "premium", pendingPlanFrom: String(from) }, from - 86_400)).toEqual({
            planId: "basic",
            pendingPlanId: "premium",
            promoted: false,
        });
    });
    it("od nowego okresu obowiązuje zaplanowany pakiet", () => {
        expect(resolveEntitledPlan({ planId: "basic", pendingPlanId: "premium", pendingPlanFrom: String(from) }, from)).toEqual({
            planId: "premium",
            pendingPlanId: null,
            promoted: true,
        });
    });
    it("bez zaplanowanej zmiany albo po jej cofnięciu: pakiet z metadanych", () => {
        expect(resolveEntitledPlan({ planId: "basic" }, from)).toEqual({ planId: "basic", pendingPlanId: null, promoted: false });
        expect(resolveEntitledPlan({ planId: "basic", pendingPlanId: "", pendingPlanFrom: "" }, from)).toEqual({ planId: "basic", pendingPlanId: null, promoted: false });
    });
});
