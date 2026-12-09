/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        salonSettings: { findUnique: vi.fn() },
        reservation: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
        reservationService: { deleteMany: vi.fn(), createMany: vi.fn() },
        user: { update: vi.fn() },
        notificationDeliveryLog: { create: vi.fn() },
        barber: { findMany: vi.fn() },
        barberDayOff: { findMany: vi.fn() },
        barberSubstitution: { findMany: vi.fn() },
        barberDayOverride: { findMany: vi.fn() },
        barberSchedule: { findMany: vi.fn() },
        salonHoliday: { findMany: vi.fn() },
        timeSlotBlock: { findMany: vi.fn() },
        service: { findMany: vi.fn() },
    };
    db.$transaction = vi.fn(async (fn: any) => fn(db));
    db.$executeRaw = vi.fn();
    return { db, sendEmail: vi.fn(), actor: { current: { id: "u_admin", role: "ADMIN", customPermissions: [] } as any }, audit: vi.fn(), schedule: vi.fn(), blocked: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/marketing/audiences", () => ({ ensureUnsubscribeToken: vi.fn().mockResolvedValue("tok") }));
vi.mock("@/lib/marketing/campaign-queue", () => ({ marketingEmailHeaders: () => ({}) }));
const OPEN = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i + 1, isOpen: true, openMinute: 420, closeMinute: 1260 }));
vi.mock("@/lib/settings/opening-hours", async (orig) => ({ ...(await orig<any>()), getSalonOpeningHours: vi.fn(async () => OPEN) }));
vi.mock("@/lib/auth/permissions", () => ({ assertStaffOrAdmin: vi.fn(async () => h.actor.current), assertPermission: vi.fn(async () => h.actor.current) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/promotions", () => ({ getActiveServicePromotions: vi.fn().mockResolvedValue([]), calculateServicePrice: (s: any) => ({ basePrice: s.price }) }));
vi.mock("@/lib/staff/schedules", async (orig) => ({ ...(await orig<any>()), getBarberDailySchedule: h.schedule }));
vi.mock("@/lib/calendar/blocked-slots", async (orig) => ({ ...(await orig<any>()), getBlockedRangesForTarget: h.blocked }));

import { walkInBarberStatus } from "@/lib/admin/fast-walkin";
import { buildWalkInPrefillHref, parseWalkInPrefill } from "@/lib/calendar/walkin-prefill";

beforeEach(() => vi.clearAllMocks());

describe("Szybki walk-in", () => {
    it("powód wyłączenia barbera zamiast pustego szarego kafelka", () => {
        expect(walkInBarberStatus({ window: { startMinute: 600, gapMinutes: 15, isNow: true }, freeUntil: "10:15", reason: null, servicesCount: 0 })).toEqual({
            label: "Wolny tylko 15 min – za krótko na usługę",
            tone: "muted",
            disabled: true,
        });
        expect(walkInBarberStatus({ window: null, reason: "Dzień wolny", servicesCount: 0 })).toMatchObject({ label: "Dzień wolny", disabled: true });
        expect(walkInBarberStatus({ window: { startMinute: 600, gapMinutes: 60, isNow: true }, freeUntil: "11:00", reason: null, servicesCount: 3 })).toMatchObject({ label: "Wolny teraz · do 11:00", disabled: false });
        expect(walkInBarberStatus({ window: { startMinute: 690, gapMinutes: 60, isNow: false }, reason: null, servicesCount: 3 })).toMatchObject({ label: "Wolny od 11:30", tone: "warning" });
    });
    it("„Inny dzień”: dane przechodzą do formularza wizyty i są walidowane", () => {
        const href = buildWalkInPrefillHref({ date: "2026-11-27", guestName: "Adam", guestPhone: "600 100 200", serviceIds: ["svc_1", "svc_2"] });
        const sp = Object.fromEntries(new URL(href, "http://x").searchParams);
        expect(parseWalkInPrefill(sp)).toEqual({ date: "2026-11-27", guestName: "Adam", guestPhone: "600 100 200", serviceIds: ["svc_1", "svc_2"] });
        expect(parseWalkInPrefill({ prefill: "walkin", date: "jutro" })).toBeNull();
        expect(parseWalkInPrefill({ prefill: "walkin", date: "2026-11-27", services: "ok,<script>", phone: "60a0" })).toMatchObject({ serviceIds: ["ok"], guestPhone: "600" });
    });
});

