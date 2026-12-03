/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        reservation: { findUnique: vi.fn(), update: vi.fn() },
        reservationService: { update: vi.fn() },
        subscriptionUsage: { create: vi.fn(), deleteMany: vi.fn() },
        userSubscription: { findFirst: vi.fn() },
        contactInquiry: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        inquiryMessage: { create: vi.fn() },
        user: { findUnique: vi.fn() },
    };
    db.$executeRaw = vi.fn(async () => 1);
    db.$transaction = vi.fn(async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(db)));
    return { db, actor: { current: { id: "u_admin", role: "ADMIN", customPermissions: [] } as any }, audit: vi.fn(), authUser: { current: { id: "u1" } as { id: string } | null }, rate: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor.current) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/locks", async (orig) => ({ ...(await orig<any>()), withAdvisoryLock: async (_k: string, fn: any) => fn(h.db) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.authUser.current } }) } }) }));
vi.mock("@/lib/security/rate-limit", () => ({ consumeRateLimit: h.rate, rateLimitKey: (...p: string[]) => p.join(":") }));

import { priceForPromoItem, validatePromoItem } from "@/lib/promotions-shared";
import { calculateServicePrice } from "@/lib/promotions";

beforeEach(() => {
    vi.clearAllMocks();
    h.authUser.current = { id: "u1" };
    h.actor.current = { id: "u_admin", role: "ADMIN", customPermissions: [] };
});

describe("Promocje: procent jak wpisany, cena w pełnych złotych", () => {
    it("67% z 50 zł → 16 zł, a podsumowanie pokazuje −67%", () => {
        const item = { pricingMode: "PERCENT_OFF" as const, value: 67 };
        expect(priceForPromoItem(item, 50)).toBe(16);
        expect(validatePromoItem(item, 50)).toEqual({ price: 16, percentOff: 67, warning: "Rabat 67% — upewnij się, że to zamierzone." });
    });
    it("odznaka w cenniku dla ceny promocyjnej % to wpisany procent", () => {
        const promo = { id: "p", name: "Zima", discountType: "PERCENTAGE" as const, discountValue: 0, targetType: "ITEMS" as any, items: [{ serviceId: "s1", pricingMode: "PERCENT_OFF" as const, value: 67 }] };
        const r = calculateServicePrice({ id: "s1", category: "HAIR", price: 50 }, [promo]);
        expect(r.discountedPrice).toBe(16);
        expect(r.promoBadge).toBe("-67%");
    });
    it("kwota rabatu — procent liczony z ceny", () => {
        expect(validatePromoItem({ pricingMode: "AMOUNT_OFF", value: 25 }, 100)).toMatchObject({ price: 75, percentOff: 25 });
    });
});
