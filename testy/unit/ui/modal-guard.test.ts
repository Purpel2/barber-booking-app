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

import { modalCloseDecision } from "@/lib/ui/modal-guard";

beforeEach(() => {
    vi.clearAllMocks();
    h.authUser.current = { id: "u1" };
    h.actor.current = { id: "u_admin", role: "ADMIN", customPermissions: [] };
});

describe("Okna: pytanie „Odrzucić zmiany?” przy zamykaniu z niezapisanymi zmianami", () => {
    const base = { closeOnClickOutside: true, closeOnEsc: true };
    it("bez zmian – zamyka jak dotąd", () => {
        for (const source of ["backdrop", "escape", "close-button"] as const) expect(modalCloseDecision({ ...base, source, dirty: false })).toBe("close");
    });
    it("ze zmianami: tło nic nie robi, Esc i „X” pytają", () => {
        expect(modalCloseDecision({ ...base, source: "backdrop", dirty: true })).toBe("ignore");
        expect(modalCloseDecision({ ...base, source: "escape", dirty: true })).toBe("confirm");
        expect(modalCloseDecision({ ...base, source: "close-button", dirty: true })).toBe("confirm");
    });
    it("wyłączone Esc / tło pozostają wyłączone", () => {
        expect(modalCloseDecision({ closeOnClickOutside: false, closeOnEsc: false, source: "backdrop", dirty: false })).toBe("ignore");
        expect(modalCloseDecision({ closeOnClickOutside: false, closeOnEsc: false, source: "escape", dirty: true })).toBe("ignore");
    });
});
