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

import { createReservation } from "@/app/(site)/reservations/actions";

const free = (slots: string[]) => ({ success: true, isWorking: true, reason: null, slots, unavailableSlots: [], pastSlots: [], allPassedForToday: false, slotsUnavailableByDuration: [], slotsUnavailableByReservation: [] });

beforeEach(() => {
    vi.clearAllMocks();
    h.db.barber.findMany.mockResolvedValue([{ id: "bA" }, { id: "bB" }, { id: "bC" }]);
    h.db.service.findMany.mockResolvedValue([
        { id: "s1", name: "Strzyżenie", duration: 30, price: 100, bufferTime: 0, category: "HAIR", barbers: [{ id: "bA" }, { id: "bB" }], barberOverrides: [{ barberId: "bB", customPrice: 130, customDuration: null, customBuffer: null }] },
    ]);
    h.db.user.findUnique.mockResolvedValue({ id: "client1", email: "c@x.pl", phonePrefix: "+48", phoneBody: "600100200", isBlocked: false, noShowCount: 0, noShowBypass: false, lastNoShowAt: null });
});

describe("„Dowolny barber”: przydział", () => {
    it("przydziela najmniej obłożonego wolnego barbera wykonującego usługę", async () => {
        h.dayAvailability.mockResolvedValue(free(["10:00"]));
        h.dayLoad.mockImplementation(async (ids: string[]) => new Map(ids.map((id) => [id, id === "bA" ? 6 : 2])));
        h.restriction.mockResolvedValueOnce({ isRestricted: false }).mockResolvedValueOnce({ isRestricted: false }).mockResolvedValue({ isRestricted: true, reason: "STOP" });

        const res = await createReservation({ date: "2030-01-07", time: "10:00", serviceIds: ["s1"], barberId: "any", paymentMethod: "ON_SITE" });

        expect(res).toMatchObject({ success: false, message: "STOP" });
        expect(h.dayAvailability.mock.calls.map((c: any[]) => c[0])).toEqual(["bA", "bB"]);
        expect(h.restriction.mock.calls.at(-1)).toEqual(["client1", "bB"]);
    });

    it("brak wolnego barbera o tej godzinie → czytelny błąd, bez zapisu", async () => {
        h.dayAvailability.mockResolvedValue({ ...free(["10:00"]), unavailableSlots: ["10:00"] });
        h.dayLoad.mockResolvedValue(new Map());
        const res = await createReservation({ date: "2030-01-07", time: "10:00", serviceIds: ["s1"], barberId: "any", paymentMethod: "ON_SITE" });
        expect(res).toEqual({ success: false, message: "O tej godzinie nie ma już wolnego barbera. Wybierz inny termin." });
    });
});
