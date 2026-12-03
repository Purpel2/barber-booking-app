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

import { slotGridFit, SLOT_STEP } from "@/lib/booking/slot-grid";
import { SLOT_STEP as AVAILABILITY_STEP } from "@/lib/booking/availability";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Czas usługi z buforem a siatka startów", () => {
    it("wspólna stała kroku z silnikiem dostępności", () => {
        expect(AVAILABILITY_STEP).toBe(SLOT_STEP);
    });
    it("20 + 15 = 35 → 10 min martwe, propozycje 15 / 30", () => {
        expect(slotGridFit(20, 15)).toEqual({ blockMinutes: 35, idleMinutes: 10, suggestions: [15, 30] });
    });
    it("wielokrotność kroku — bez ostrzeżenia", () => {
        expect(slotGridFit(45, 15).idleMinutes).toBe(0);
        expect(slotGridFit(20, 10).idleMinutes).toBe(0);
    });
});
