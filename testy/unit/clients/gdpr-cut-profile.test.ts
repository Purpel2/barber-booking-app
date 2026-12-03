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

beforeEach(() => {
    vi.clearAllMocks();
    h.db.barber.findMany.mockResolvedValue([{ id: "bA" }, { id: "bB" }, { id: "bC" }]);
    h.db.service.findMany.mockResolvedValue([
        { id: "s1", name: "Strzyżenie", duration: 30, price: 100, bufferTime: 0, category: "HAIR", barbers: [{ id: "bA" }, { id: "bB" }], barberOverrides: [{ barberId: "bB", customPrice: 130, customDuration: null, customBuffer: null }] },
    ]);
    h.db.user.findUnique.mockResolvedValue({ id: "client1", email: "c@x.pl", phonePrefix: "+48", phoneBody: "600100200", isBlocked: false, noShowCount: 0, noShowBypass: false, lastNoShowAt: null });
});

describe("Formuła strzyżenia w eksporcie RODO", () => {
    it("pakiet danych zawiera formułę i jest w wydruku (z escapowaniem)", async () => {
        const { fetchClientGdprDataPackage, generatePrintableGdprHtml } = await import("@/lib/admin/gdpr-tools");
        h.db.user.findUnique.mockResolvedValue({
            id: "client1", fullName: "Jan K", firstName: "Jan", lastName: "K", email: "c@x.pl", phonePrefix: "+48", phoneBody: "600100200",
            createdAt: new Date("2026-01-01"), tags: [], preferences: null, technicalNotes: null, restrictions: [], subscriptions: [], reservations: [], transactions: [], reviews: [], notifications: [],
            cutProfile: { sides: "1.5 mm", fade: "Mid fade", top: "<b>4 cm</b>", beard: null, product: null, notes: null, updatedAt: new Date("2026-11-20T10:00:00Z"), updatedBy: { fullName: "Piotr Barber" } },
        });
        const pkg = await fetchClientGdprDataPackage("client1");
        expect(pkg?.cutProfile).toMatchObject({ sides: "1.5 mm", fade: "Mid fade", updatedByName: "Piotr Barber" });
        const html = generatePrintableGdprHtml(pkg!);
        expect(html).toContain("Formuła strzyżenia");
        expect(html).toContain("&lt;b&gt;4 cm&lt;/b&gt;");
    });
});
