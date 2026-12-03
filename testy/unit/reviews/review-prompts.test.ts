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

import { reviewPromptSkipReason } from "@/lib/reviews/prompt-policy";
import { processReviewPrompts } from "@/lib/cron/review-prompts";

beforeEach(() => vi.clearAllMocks());

describe("Prośba o opinię Google z limitem", () => {
    const now = new Date("2026-11-26T12:00:00Z");
    const base = { hasEmail: true, reviewEmailConsent: true, optedOut: false, reviewsCount: 0, lastReviewPromptAt: null, refunded: false, now };
    it("kolejność powodów pominięcia", () => {
        expect(reviewPromptSkipReason(base)).toBeNull();
        expect(reviewPromptSkipReason({ ...base, reviewEmailConsent: false })).toBe("NO_CONSENT");
        expect(reviewPromptSkipReason({ ...base, reviewsCount: 1 })).toBe("ALREADY_REVIEWED");
        expect(reviewPromptSkipReason({ ...base, refunded: true })).toBe("REFUNDED");
        expect(reviewPromptSkipReason({ ...base, lastReviewPromptAt: new Date("2026-10-01T00:00:00Z") })).toBe("COOLDOWN");
        expect(reviewPromptSkipReason({ ...base, lastReviewPromptAt: new Date("2026-05-01T00:00:00Z") })).toBeNull();
    });

    it("cron: jedna prośba na klienta w paczce, zapis lastReviewPromptAt, stały klient pominięty", async () => {
        h.db.salonSettings.findUnique.mockResolvedValue({ reviewPromptEnabled: true, googleReviewUrl: "https://g.page/r/x/review", reviewPromptDelayHours: 2 });
        const user = (id: string, extra: any = {}) => ({ id, firstName: "Jan", email: `${id}@x.pl`, reviewEmailConsent: true, marketingOptOutAt: null, lastReviewPromptAt: null, _count: { reviews: 0 }, ...extra });
        h.db.reservation.findMany.mockResolvedValue([
            { id: "r1", barber: { name: "Kuba" }, user: user("u1"), transaction: null },
            { id: "r2", barber: { name: "Kuba" }, user: user("u1"), transaction: null },
            { id: "r3", barber: { name: "Kuba" }, user: user("u2", { lastReviewPromptAt: new Date("2026-11-01T00:00:00Z") }), transaction: null },
            { id: "r4", barber: { name: "Kuba" }, user: user("u3"), transaction: { _count: { refunds: 1 } } },
        ]);
        h.db.reservation.updateMany.mockResolvedValue({ count: 1 });
        h.sendEmail.mockResolvedValue({ success: true, provider: "MOCK", messageId: "m" });
        const res = await processReviewPrompts(now);
        expect(res.sent).toBe(1);
        expect(res.skipped).toEqual({ NO_CONSENT: 0, ALREADY_REVIEWED: 0, COOLDOWN: 2, REFUNDED: 1 });
        expect(h.db.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { lastReviewPromptAt: now } });
        expect(h.sendEmail).toHaveBeenCalledTimes(1);
    });
});

