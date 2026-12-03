/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { findUnique: vi.fn(), update: vi.fn() },
        notification: { create: vi.fn(), createMany: vi.fn() },
        notificationDeliveryLog: { create: vi.fn() },
        reservation: { findUnique: vi.fn() },
        portfolioItem: { findMany: vi.fn(), count: vi.fn(), create: vi.fn(), findUnique: vi.fn(), delete: vi.fn(), update: vi.fn() },
    };
    return {
        db,
        sendEmail: vi.fn(),
        staffUser: { current: { id: "u_barber", role: "STAFF", barber: { id: "b1" } } as any },
        upload: vi.fn(),
        removeFile: vi.fn(),
        audit: vi.fn(),
    };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({
    assertStaffOrAdmin: vi.fn(async () => h.staffUser.current),
    assertPermission: vi.fn(async () => ({ id: "admin1", role: "ADMIN" })),
}));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/storage/portfolio-images", () => ({ uploadPortfolioImage: h.upload, deletePortfolioImage: h.removeFile }));
vi.mock("@/app/(site)/profile/actions", () => ({ uploadMyAvatarAction: vi.fn() }));

import { addMonthsKey, buildMonthGrid, chunk, daysInMonth, parseDayKey, parseScheduleView } from "@/lib/staff/schedule-views";

beforeEach(() => {
    vi.clearAllMocks();
    h.staffUser.current = { id: "u_barber", role: "STAFF", barber: { id: "b1" } };
    h.sendEmail.mockResolvedValue({ success: true, provider: "MOCK", messageId: "m1" });
    h.removeFile.mockResolvedValue(true);
});

describe("Grafik barbera: widoki", () => {
    it("parametry widoku i daty", () => {
        expect(parseScheduleView(undefined)).toBe("week");
        expect(parseScheduleView("month")).toBe("month");
        expect(parseScheduleView("year")).toBe("week");
        expect(parseDayKey("2026-02-30", "2026-11-26")).toBe("2026-11-26");
        expect(parseDayKey("2026-12-31", "x")).toBe("2026-12-31");
    });
    it("siatka miesiąca od poniedziałku (listopad 2026 zaczyna się w niedzielę)", () => {
        const grid = buildMonthGrid("2026-11-15");
        expect(grid[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
        expect(grid[0][6]).toBe("2026-11-01");
        expect(grid.every((w) => w.length === 7)).toBe(true);
        expect(grid.flat().filter(Boolean)).toHaveLength(30);
        expect(daysInMonth("2028-02-10")).toHaveLength(29);
        expect(addMonthsKey("2026-12-15", 1)).toBe("2027-01-01");
        expect(addMonthsKey("2026-01-31", -1)).toBe("2025-12-01");
        expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    });
});
