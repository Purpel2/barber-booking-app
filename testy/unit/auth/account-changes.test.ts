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

import { changeUserPassword, updateUserEmail } from "@/app/(site)/profile/actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
});

describe("Zmiana hasła i adresu e-mail", () => {
    it("hasło: wymaga poprawnego obecnego hasła", async () => {
        h.supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "jan@x.pl" } } });
        h.supabase.auth.signInWithPassword.mockResolvedValueOnce({ error: { message: "Invalid login credentials" } });
        expect(await changeUserPassword("zle-haslo", "Nowe-Haslo-123")).toEqual({ success: false, message: "Obecne hasło jest nieprawidłowe." });
        expect(h.supabase.auth.updateUser).not.toHaveBeenCalled();

        h.supabase.auth.signInWithPassword.mockResolvedValueOnce({ error: null });
        expect((await changeUserPassword("Stare-Haslo-1", "Nowe-Haslo-123")).success).toBe(true);
        expect(h.supabase.auth.signInWithPassword).toHaveBeenLastCalledWith({ email: "jan@x.pl", password: "Stare-Haslo-1" });
        expect(h.supabase.auth.updateUser).toHaveBeenCalledWith({ password: "Nowe-Haslo-123" });
        expect(await changeUserPassword("", "Nowe-Haslo-123")).toEqual({ success: false, message: "Podaj obecne hasło." });
    });

    it("e-mail: link potwierdzający, baza bez zmian do potwierdzenia", async () => {
        h.supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "jan@x.pl" } }, error: null });
        h.db.user.findFirst.mockResolvedValue(null);
        const res = await updateUserEmail("Nowy@X.pl");
        expect(res.success).toBe(true);
        expect(h.supabase.auth.updateUser).toHaveBeenCalledWith({ email: "nowy@x.pl" }, { emailRedirectTo: expect.stringContaining("/auth/callback?next=") });
        expect(h.db.user.update).not.toHaveBeenCalled();
    });
});
