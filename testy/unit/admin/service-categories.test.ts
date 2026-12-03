/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { findUnique: vi.fn(), findMany: vi.fn() },
        notification: { create: vi.fn() },
        contactInquiry: { findMany: vi.fn() },
        reservation: { findMany: vi.fn() },
    };
    return { db, sendEmail: vi.fn(), schedule: vi.fn(), blocked: vi.fn(), actor: { id: "u_admin", role: "ADMIN", customPermissions: [] as string[] } };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/marketing/campaign-queue", () => ({ cancelScheduledCampaign: vi.fn(), enqueueCampaign: vi.fn(), processCampaignQueue: vi.fn() }));
vi.mock("@/lib/marketing/audiences", () => ({ canReceive: vi.fn(), loadAudience: vi.fn() }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/staff/schedules", async (orig) => ({ ...(await orig<any>()), getBarberDailySchedule: h.schedule }));
vi.mock("@/lib/calendar/blocked-slots", async (orig) => ({ ...(await orig<any>()), getBlockedRangesForTarget: h.blocked }));

import { groupByCategory, distinctCategories } from "@/lib/services/category";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Kategorie usług", () => {
    const s = [
        { id: "1", name: "Strzyżenie klasyczne", category: "HAIR" as const },
        { id: "2", name: "Combo", category: "COMBO" as const },
        { id: "3", name: "Trymowanie brody", category: "BEARD" as const },
        { id: "4", name: "Fade", category: "HAIR" as const },
    ];
    it("grupy w kolejności kanonicznej, puste pominięte", () => {
        expect(groupByCategory(s).map((g) => [g.category, g.items.length])).toEqual([["HAIR", 2], ["BEARD", 1], ["COMBO", 1]]);
    });
    it("wyszukiwanie bez polskich znaków", () => {
        expect(groupByCategory(s, "strzyz").flatMap((g) => g.items.map((i) => i.id))).toEqual(["1"]);
    });
    it("distinctCategories — unikalne, w kolejności kanonicznej", () => {
        expect(distinctCategories(["CARE", "HAIR", "CARE"])).toEqual(["HAIR", "CARE"]);
    });
});
