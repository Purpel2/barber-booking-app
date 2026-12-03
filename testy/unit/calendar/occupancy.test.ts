import { describe, it, expect, vi } from "vitest";

const db = vi.hoisted(() => ({
    user: { findMany: vi.fn() },
    reservation: { findMany: vi.fn() },
    transaction: { findMany: vi.fn() },
    barber: { findMany: vi.fn() },
    service: { findMany: vi.fn() },
    promotion: { findMany: vi.fn() },
    membershipPlan: { findMany: vi.fn() },
    staffRole: { findMany: vi.fn() },
    userSubscription: { findMany: vi.fn() },
    review: { findMany: vi.fn() },
    contactInquiry: { findMany: vi.fn() },
    timeOffRequest: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { dayOccupancyPercent } from "@/lib/calendar/occupancy";

describe("Obłożenie dnia w widoku miesiąca", () => {
    const open = { isOpen: true, openMinute: 540, closeMinute: 1200 };
    it("minuty / (godziny × barberzy), z limitem 100%", () => {
        expect(dayOccupancyPercent({ bookedMinutes: 660, opening: open, barberCount: 2 })).toBe(50);
        expect(dayOccupancyPercent({ bookedMinutes: 5000, opening: open, barberCount: 2 })).toBe(100);
    });
    it("dzień zamknięty, brak konfiguracji lub barberów → brak wskaźnika", () => {
        expect(dayOccupancyPercent({ bookedMinutes: 60, opening: { ...open, isOpen: false }, barberCount: 2 })).toBeNull();
        expect(dayOccupancyPercent({ bookedMinutes: 60, opening: { isOpen: true, openMinute: 0, closeMinute: 1440 }, barberCount: 2 })).toBeNull();
        expect(dayOccupancyPercent({ bookedMinutes: 60, opening: undefined, barberCount: 2 })).toBeNull();
        expect(dayOccupancyPercent({ bookedMinutes: 60, opening: open, barberCount: 0 })).toBeNull();
    });
});
