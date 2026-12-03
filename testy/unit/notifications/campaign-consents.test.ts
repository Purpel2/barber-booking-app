import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { canReceive, matchesPreset, type AudienceUserInput } from "@/lib/marketing/audience-presets";

const DAY = 86_400_000;
const now = new Date("2026-11-22T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY);

describe("Odbiorcy kampanii i zgody", () => {
    const base: AudienceUserInput = {
        id: "u1",
        fullName: "Jan",
        email: "jan@example.com",
        marketingEmailConsent: false,
        marketingOptOutAt: null,
        hasActiveSubscription: false,
        lastVisit: { at: daysAgo(45), barberId: "b1" },
        hasUpcoming: false,
    };
    it("presety: powrót >30, nieaktywni >90, wg barbera, VIP", () => {
        expect(matchesPreset(base, "WINBACK_30", now)).toBe(true);
        expect(matchesPreset(base, "INACTIVE_90", now)).toBe(false);
        expect(matchesPreset({ ...base, lastVisit: { at: daysAgo(120), barberId: "b1" } }, "INACTIVE_90", now)).toBe(true);
        expect(matchesPreset({ ...base, hasUpcoming: true }, "WINBACK_30", now)).toBe(false);
        expect(matchesPreset(base, "BY_BARBER", now, "b1")).toBe(true);
        expect(matchesPreset(base, "BY_BARBER", now, "b2")).toBe(false);
        expect(matchesPreset(base, "VIP", now)).toBe(false);
    });
    it("kanały wymagają zgody, opt-out wyklucza wszystko", () => {
        const m = { userId: "u1", fullName: "Jan", email: "jan@example.com", emailConsent: false, optedOut: false };
        expect(canReceive(m, "EMAIL")).toBe(false);
        expect(canReceive({ ...m, emailConsent: true }, "EMAIL")).toBe(true);
        expect(canReceive({ ...m, emailConsent: true, email: null }, "EMAIL")).toBe(false);
        expect(canReceive(m, "IN_APP")).toBe(true);
        expect(canReceive({ ...m, optedOut: true }, "IN_APP")).toBe(false);
    });
});
