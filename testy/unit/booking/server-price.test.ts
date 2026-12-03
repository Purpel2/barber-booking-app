/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
    db: {
        barber: { findMany: vi.fn() },
        service: { findMany: vi.fn() },
        user: { findUnique: vi.fn() },
        salonSettings: { findUnique: vi.fn().mockResolvedValue(null) },
    } as any,
    restriction: vi.fn(),
    dayAvailability: vi.fn(),
    dayLoad: vi.fn(),
}));

vi.mock("@/lib/security/rate-limit", () => ({ checkRateLimits: vi.fn().mockResolvedValue(null), clientIp: vi.fn().mockResolvedValue("203.0.113.7"), consumeRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 9, retryAfterSeconds: 0 }), rateLimitKey: (s: string, v: string) => `${s}:${v}` }));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "client1", email: "c@x.pl" } }, error: null }) } }) }));
vi.mock("@/lib/promotions", async (orig) => ({ ...(await orig<typeof import("@/lib/promotions")>()), getActiveServicePromotions: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/reservations/restrictions", () => ({ checkClientBarberRestriction: h.restriction }));
vi.mock("@/lib/booking/availability", async (orig) => ({
    ...(await orig<typeof import("@/lib/booking/availability")>()),
    getBarberDayAvailability: h.dayAvailability,
    countBarberDayLoad: h.dayLoad,
}));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/stripe", () => ({ stripe: {} }));

import { previewBookingQuoteAction } from "@/app/(site)/reservations/actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.db.barber.findMany.mockResolvedValue([{ id: "bA" }, { id: "bB" }, { id: "bC" }]);
    h.db.service.findMany.mockResolvedValue([
        { id: "s1", name: "Strzyżenie", duration: 30, price: 100, bufferTime: 0, category: "HAIR", barbers: [{ id: "bA" }, { id: "bB" }], barberOverrides: [{ barberId: "bB", customPrice: 130, customDuration: null, customBuffer: null }] },
    ]);
    h.db.user.findUnique.mockResolvedValue({ id: "client1", email: "c@x.pl", phonePrefix: "+48", phoneBody: "600100200", isBlocked: false, noShowCount: 0, noShowBypass: false, lastNoShowAt: null });
});

describe("Cena wizyty liczona na serwerze", () => {
    it("„Dowolny barber”: zakres cen z cennika kandydatów", async () => {
        const res = await previewBookingQuoteAction({ serviceIds: ["s1"], barberId: "any", date: "2030-01-07", time: "10:00" });
        expect(res).toMatchObject({ success: true, minPrice: 100, maxPrice: 130 });
    });

    it("konkretny barber: cena z nadpisania cennika", async () => {
        h.db.service.findMany.mockResolvedValue([{ id: "s1", name: "Strzyżenie", duration: 30, price: 100, bufferTime: 0, category: "HAIR", barberOverrides: [{ barberId: "bB", customPrice: 130, customDuration: null, customBuffer: null }] }]);
        const res = await previewBookingQuoteAction({ serviceIds: ["s1"], barberId: "bB", date: "2030-01-07", time: "10:00" });
        expect(res).toMatchObject({ success: true, totalPrice: 130, minPrice: 130, maxPrice: 130 });
    });
});
