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

import { AUDIT_CATEGORIES, auditCategoryOf, auditCategoryWhere, isAuditCategoryId, type AuditCategoryId } from "@/lib/admin/audit-categories";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Kategorie dziennika zdarzeń", () => {
    const matchesWhere = (action: string, id: AuditCategoryId) => {
        const test = (c: any) => (typeof c.action === "string" ? c.action === action : action.startsWith(c.action.startsWith));
        return auditCategoryWhere(id).AND.every((part: any) => ("OR" in part ? part.OR.some(test) : !part.NOT.OR.some(test)));
    };
    const samples = ["CASH_DRAWER_CLOSED", "SCHEDULE_EXCEPTION_SAVED", "CAMPAIGN_SENT", "DATA_EXPORTED", "SALON_SETTINGS_UPDATED", "CLIENT_ANONYMIZED", "PROMOTION_CREATED", "SOMETHING_NEW"];

    it("mapowanie akcji → kategoria", () => {
        expect(auditCategoryOf("CASH_DRAWER_CLOSED")).toBe("FINANCE");
        expect(auditCategoryOf("DATA_EXPORTED")).toBe("SECURITY");
        expect(auditCategoryOf("SOMETHING_NEW")).toBe("OTHER");
        expect(isAuditCategoryId("FINANCE")).toBe(true);
        expect(isAuditCategoryId("NOPE")).toBe(false);
    });
    it("filtr w bazie jest spójny z auditCategoryOf (każda akcja w dokładnie jednej kategorii)", () => {
        const ids: AuditCategoryId[] = [...AUDIT_CATEGORIES.map((c) => c.id), "OTHER"];
        for (const a of samples) {
            const hits = ids.filter((id) => matchesWhere(a, id));
            expect(hits, a).toEqual([auditCategoryOf(a)]);
        }
    });
});
