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

import { slotTiles } from "@/lib/booking/slot-states";

beforeEach(() => {
    vi.clearAllMocks();
    h.authUser.current = { id: "u1" };
    h.actor.current = { id: "u_admin", role: "ADMIN", customPermissions: [] };
});

describe("Nowa wizyta: godziny z grafiku", () => {
    it("wolna / zajęta / za krótko / minęła", () => {
        expect(
            slotTiles({ slots: ["09:00", "09:15", "09:30", "09:45"], pastSlots: ["09:00"], slotsUnavailableByReservation: ["09:15"], slotsUnavailableByDuration: ["09:30"] })
        ).toEqual([
            { time: "09:00", state: "past" },
            { time: "09:15", state: "busy" },
            { time: "09:30", state: "short" },
            { time: "09:45", state: "free" },
        ]);
    });
});
