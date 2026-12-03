/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const supabase: any = {
    auth: {
        signInWithPassword: vi.fn(),
        signOut: vi.fn().mockResolvedValue({}),
        resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
        getUser: vi.fn(),
        updateUser: vi.fn().mockResolvedValue({ error: null }),
        exchangeCodeForSession: vi.fn(),
        verifyOtp: vi.fn(),
    },
};
const adminAuth = { deleteUser: vi.fn() };

vi.mock("@/lib/security/rate-limit", () => ({ checkRateLimits: vi.fn().mockResolvedValue(null), clientIp: vi.fn().mockResolvedValue("203.0.113.7"), consumeRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 9, retryAfterSeconds: 0 }), rateLimitKey: (s: string, v: string) => `${s}:${v}` }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn(async () => supabase) }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: adminAuth } }) }));
vi.mock("@/lib/prisma", () => ({
    prisma: {
        user: { findUnique: vi.fn(), create: vi.fn() },
        salonSettings: { findUnique: vi.fn(), create: vi.fn() },
        reminderRuleSet: { findUnique: vi.fn() },
        timeSlotBlock: { findMany: vi.fn() },
        salonHoliday: { findMany: vi.fn() },
    },
}));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn() }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/finance/staff-alerts", () => ({ notifyAdmins: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/staff-invitations", () => ({ consumeStaffInvitation: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { requestPasswordResetAction, updatePasswordAction } from "@/app/actions/auth";
import { GET as authCallback } from "@/app/auth/callback/route";
import { NextRequest } from "next/server";

const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
};

beforeEach(() => vi.clearAllMocks());

describe("Odzyskiwanie hasła", () => {
    it("ten sam neutralny komunikat niezależnie od istnienia konta; redirect przez /auth/callback", async () => {
        vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://freshcut.pl");
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const ok = await requestPasswordResetAction(form({ email: "Jan@Example.pl" }));
        supabase.auth.resetPasswordForEmail.mockResolvedValueOnce({ error: { message: "User not found" } });
        const missing = await requestPasswordResetAction(form({ email: "brak@example.pl" }));
        expect(ok).toEqual(missing);
        expect(ok).toMatchObject({ success: true, message: expect.stringContaining("Jeśli konto") });
        expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith("jan@example.pl", {
            redirectTo: "https://freshcut.pl/auth/callback?next=/reset-password",
        });
        vi.unstubAllEnvs();
    });

    it("updatePasswordAction: min. 8 znaków, zgodne potwierdzenie, wymagana sesja odzyskiwania", async () => {
        expect(await updatePasswordAction(form({ password: "krotkie", confirmPassword: "krotkie" }))).toEqual({ error: expect.stringContaining("8") });
        expect(await updatePasswordAction(form({ password: "Haslo12345", confirmPassword: "Haslo12346" }))).toEqual({ error: "Hasła nie są identyczne." });
        supabase.auth.getUser.mockResolvedValueOnce({ data: { user: null } });
        expect(await updatePasswordAction(form({ password: "Haslo12345", confirmPassword: "Haslo12345" }))).toEqual({ error: expect.stringContaining("wygasł") });
        expect(supabase.auth.updateUser).not.toHaveBeenCalled();

        supabase.auth.getUser.mockResolvedValueOnce({ data: { user: { id: "user_9" } } });
        (prisma.user.findUnique as any).mockResolvedValueOnce({ isArchived: false });
        expect(await updatePasswordAction(form({ password: "Haslo12345", confirmPassword: "Haslo12345" }))).toEqual({ success: true });
        expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: "Haslo12345" });
    });

    it("/auth/callback: wymiana kodu → /reset-password; obca domena w `next` odrzucona", async () => {
        supabase.auth.exchangeCodeForSession.mockResolvedValue({ error: null });
        const ok = await authCallback(new NextRequest("https://freshcut.pl/auth/callback?code=abc&next=/reset-password"));
        expect(ok.headers.get("location")).toBe("https://freshcut.pl/reset-password");
        const evil = await authCallback(new NextRequest("https://freshcut.pl/auth/callback?code=abc&next=//evil.com"));
        expect(evil.headers.get("location")).toBe("https://freshcut.pl/reset-password");
        supabase.auth.exchangeCodeForSession.mockResolvedValue({ error: { message: "expired" } });
        const bad = await authCallback(new NextRequest("https://freshcut.pl/auth/callback?code=old"));
        expect(bad.headers.get("location")).toBe("https://freshcut.pl/reset-password?error=link");
    });
});
