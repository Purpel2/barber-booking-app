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
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { notifyAdmins } from "@/lib/finance/staff-alerts";
import { deleteSupabaseAuthUser } from "@/lib/auth/auth-user-deletion";
import { loginUser } from "@/app/actions/auth";

const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
};

beforeEach(() => vi.clearAllMocks());

describe("Usunięcie konta logowania (RODO art. 17)", () => {
    it("wywołuje auth.admin.deleteUser i zapisuje AUTH_USER_DELETED", async () => {
        adminAuth.deleteUser.mockResolvedValue({ error: null });
        expect(await deleteSupabaseAuthUser({ userId: "user_1", actorUserId: "user_1", requestedBy: "SELF" })).toEqual({ ok: true });
        expect(adminAuth.deleteUser).toHaveBeenCalledWith("user_1");
        expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "AUTH_USER_DELETED", entityId: "user_1" }));
    });

    it("błąd Supabase → AUTH_DELETE_FAILED + alert dla administratorów", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        adminAuth.deleteUser.mockResolvedValue({ error: { message: "Database error deleting user" } });
        const res = await deleteSupabaseAuthUser({ userId: "user_2", actorUserId: "admin_1", requestedBy: "ADMIN" });
        expect(res.ok).toBe(false);
        expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "AUTH_DELETE_FAILED", entityId: "user_2" }));
        expect(notifyAdmins).toHaveBeenCalledWith(prisma, expect.objectContaining({ title: "Usuń konto logowania ręcznie" }));
    });

    it("konto już nieistniejące w Supabase traktowane jako sukces", async () => {
        adminAuth.deleteUser.mockResolvedValue({ error: { message: "User not found" } });
        expect((await deleteSupabaseAuthUser({ userId: "user_3", actorUserId: null, requestedBy: "ADMIN" })).ok).toBe(true);
    });

    it("loginUser: konto zarchiwizowane → wylogowanie, bez odtworzenia profilu", async () => {
        supabase.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "user_1", email: "x@y.pl" } }, error: null });
        (prisma.user.findUnique as any).mockResolvedValue({ id: "user_1", isArchived: true });
        const res = await loginUser(form({ email: "x@y.pl", password: "Haslo1234" }));
        expect(res).toEqual({ error: expect.stringContaining("usunięte") });
        expect(supabase.auth.signOut).toHaveBeenCalled();
        expect(prisma.user.create).not.toHaveBeenCalled();
    });
});
