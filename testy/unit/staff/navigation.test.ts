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

import { getStaffNav, isFocusChairPath, isStaffNavActive, STAFF_NAV } from "@/lib/staff/nav";

beforeEach(() => {
    vi.clearAllMocks();
    h.staffUser.current = { id: "u_barber", role: "STAFF", barber: { id: "b1" } };
    h.sendEmail.mockResolvedValue({ success: true, provider: "MOCK", messageId: "m1" });
    h.removeFile.mockResolvedValue(true);
});

describe("Nawigacja stanowiska", () => {
    it("pięć pozycji dla barbera, bez portfolio dla recepcji; Ustawienia poza dolnym paskiem", () => {
        expect(getStaffNav({ isBarber: true }).map((i) => i.label)).toEqual(["Mój fotel", "Grafik", "Moje portfolio", "Powiadomienia", "Ustawienia"]);
        expect(getStaffNav({ isBarber: false }).map((i) => i.id)).not.toContain("portfolio");
        expect(STAFF_NAV.filter((i) => i.mobile).map((i) => i.id)).not.toContain("settings");
    });
    it("aktywna pozycja i ścieżka trybu fotela", () => {
        expect(isStaffNavActive("/staff/schedule", "/staff/schedule")).toBe(true);
        expect(isStaffNavActive("/staff/schedules", "/staff/schedule")).toBe(false);
        expect(isFocusChairPath("/staff/chair")).toBe(true);
        expect(isFocusChairPath("/staff/my-chair")).toBe(false);
    });
});
