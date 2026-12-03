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
import { assertPermission } from "@/lib/auth/permissions";
import { getSalonSettings, getSalonRulesConfig } from "@/app/admin/settings/actions";
import { getNotificationRules } from "@/app/admin/communications/actions";

beforeEach(() => vi.clearAllMocks());

describe("Ustawienia salonu niedostępne bez uprawnień", () => {
    beforeEach(() => {
        (assertPermission as any).mockRejectedValue(new Error("Brak autoryzacji"));
    });

    it("getSalonSettings: odmowa i brak odczytu/tworzenia wiersza", async () => {
        await expect(getSalonSettings()).rejects.toThrow("Brak autoryzacji");
        expect(assertPermission).toHaveBeenCalledWith("MANAGE_SETTINGS");
        expect(prisma.salonSettings.findUnique).not.toHaveBeenCalled();
        expect(prisma.salonSettings.create).not.toHaveBeenCalled();
    });

    it("getSalonRulesConfig: odmowa przed odczytem blokad i świąt", async () => {
        await expect(getSalonRulesConfig()).rejects.toThrow();
        expect(prisma.timeSlotBlock.findMany).not.toHaveBeenCalled();
    });

    it("getNotificationRules: wymaga MANAGE_COMMUNICATIONS", async () => {
        await expect(getNotificationRules()).rejects.toThrow();
        expect(assertPermission).toHaveBeenCalledWith("MANAGE_COMMUNICATIONS");
        expect(prisma.reminderRuleSet.findUnique).not.toHaveBeenCalled();
    });

    it("z uprawnieniem reguły przypomnień pochodzą z ReminderRuleSet", async () => {
        (assertPermission as any).mockResolvedValue({ id: "admin_1" });
        (prisma.reminderRuleSet.findUnique as any).mockResolvedValue({
            reminderHoursBefore: 24, followUpHoursAfter: 3, vipExpiryDaysBefore: 5,
            sendEmailConfirmations: true, sendInAppAlerts: true,
        });
        expect(await getNotificationRules()).toMatchObject({ reminderHoursBefore: 24, sendEmailConfirmations: true });
    });
});
