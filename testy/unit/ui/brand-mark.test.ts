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

import { brandWordmarkHtml } from "@/lib/notifications/email-layout";

beforeEach(() => {
    vi.clearAllMocks();
    h.authUser.current = { id: "u1" };
    h.actor.current = { id: "u_admin", role: "ADMIN", customPermissions: [] };
});

describe("Logotyp: „Fresh” biały, „Cut” złoty", () => {
    it("nagłówek e-maila dzieli nazwę na kolory; obca nazwa – złota i escapowana", () => {
        const html = brandWordmarkHtml("Fresh Cut Barbershop");
        expect(html).toContain('<span style="color:#ffffff">Fresh</span> <span style="color:#e9c176">Cut</span>');
        expect(html).toContain("Barbershop");
        expect(brandWordmarkHtml("<b>Inny</b>")).toContain("&lt;b&gt;Inny&lt;/b&gt;");
    });
});
