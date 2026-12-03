import { describe, it, expect } from "vitest";
import { usagePeriodStart } from "@/lib/membership/billing";

describe("Klub VIP: okres liczenia wykorzystania", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    it("Stripe: bieżący okres ze Stripe", () => {
        const start = new Date("2026-11-15T10:00:00Z");
        expect(usagePeriodStart({ currentPeriodStart: start, expiresAt: new Date("2026-12-15T10:00:00Z") }, now)).toEqual(start);
    });
    it("pakiet nadany na rok bez okresu Stripe: miesięczna rocznica założenia, nie data z przyszłości", () => {
        const sub = { currentPeriodStart: null, expiresAt: new Date("2027-09-01T00:00:00Z"), createdAt: new Date("2026-09-10T08:00:00Z") };
        expect(usagePeriodStart(sub, now)).toEqual(new Date("2026-11-10T08:00:00Z"));
        expect(usagePeriodStart(sub, new Date("2026-12-05T00:00:00Z"))).toEqual(new Date("2026-11-10T08:00:00Z"));
        expect(usagePeriodStart(sub, new Date("2026-12-10T09:00:00Z"))).toEqual(new Date("2026-12-10T08:00:00Z"));
    });
    it("koniec miesiąca: 31. → ostatni dzień krótszego miesiąca", () => {
        const sub = { currentPeriodStart: null, expiresAt: new Date("2027-12-31T00:00:00Z"), createdAt: new Date("2026-01-31T00:00:00Z") };
        expect(usagePeriodStart(sub, new Date("2026-03-01T00:00:00Z"))).toEqual(new Date("2026-02-28T00:00:00Z"));
    });
    it("okres Stripe z przyszłości nie wyłącza liczenia", () => {
        const sub = { currentPeriodStart: new Date("2026-12-10T00:00:00Z"), expiresAt: new Date("2027-01-10T00:00:00Z"), createdAt: new Date("2026-10-10T00:00:00Z") };
        expect(usagePeriodStart(sub, now)).toEqual(new Date("2026-11-10T00:00:00Z"));
    });
});
