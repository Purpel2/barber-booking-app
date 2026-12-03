/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const supabase: any = {
        auth: {
            signUp: vi.fn(),
            signOut: vi.fn().mockResolvedValue({}),
            getUser: vi.fn(),
            signInWithPassword: vi.fn(),
            updateUser: vi.fn().mockResolvedValue({ error: null }),
        },
    };
    const adminAuth = { deleteUser: vi.fn().mockResolvedValue({ error: null }) };
    const db: any = {
        user: { create: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
        staffInvitation: { findFirst: vi.fn(), updateMany: vi.fn() },
        auditLog: { create: vi.fn() },
    };
    db.$transaction = vi.fn(async (cb: any) => cb(db));
    const headerMap = new Map<string, string>();
    return { supabase, adminAuth, db, headerMap };
});

vi.mock("@/lib/security/rate-limit", () => ({ checkRateLimits: vi.fn().mockResolvedValue(null), clientIp: vi.fn().mockResolvedValue("203.0.113.7"), consumeRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 9, retryAfterSeconds: 0 }), rateLimitKey: (s: string, v: string) => `${s}:${v}` }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn(async () => h.supabase) }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: h.adminAuth } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headerMap.get(k.toLowerCase()) ?? null }) }));
vi.mock("@/lib/stripe", () => ({ stripe: { refunds: { create: vi.fn().mockResolvedValue({ id: "re_1" }) }, checkout: { sessions: { retrieve: vi.fn() } } } }));

import { getRequestContext, recordAuditLog } from "@/lib/admin/audit-logger";

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
});

describe("Dziennik zdarzeń: IP i User-Agent", () => {
    it("pierwszy adres z x-forwarded-for i user-agent bieżącego żądania", async () => {
        h.headerMap.set("x-forwarded-for", "83.12.1.2, 10.0.0.1");
        h.headerMap.set("user-agent", "Mozilla/5.0 Test");
        expect(await getRequestContext()).toEqual({ ipAddress: "83.12.1.2", userAgent: "Mozilla/5.0 Test" });
        await recordAuditLog({ userId: "a1", action: "X", entity: "Y" });
        expect(h.db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ ipAddress: "83.12.1.2", userAgent: "Mozilla/5.0 Test" }) });
    });

    it("jawne wartości mają pierwszeństwo; brak nagłówków → null", async () => {
        await recordAuditLog({ userId: "a1", action: "X", entity: "Y", ipAddress: "1.1.1.1", userAgent: "cron" });
        expect(h.db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ ipAddress: "1.1.1.1", userAgent: "cron" }) });
        expect(await getRequestContext()).toEqual({ ipAddress: null, userAgent: null });
    });
});
