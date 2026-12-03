import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { mapStripeStatus, usagePeriodStart } from "@/lib/membership/billing";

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
