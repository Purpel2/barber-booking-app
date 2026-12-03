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

import { FOCUS_PRIMARY_LABEL, longPressProgress, resolveFocusState } from "@/lib/staff/focus-chair";

beforeEach(() => {
    vi.clearAllMocks();
    h.staffUser.current = { id: "u_barber", role: "STAFF", barber: { id: "b1" } };
    h.sendEmail.mockResolvedValue({ success: true, provider: "MOCK", messageId: "m1" });
    h.removeFile.mockResolvedValue(true);
});

describe("Tryb fotela: jeden główny przycisk", () => {
    const a = (id: string, status: string, startMinute: number) => ({ id, status, startMinute });
    it("klient w fotelu → Zakończ i rozlicz; kolejne dwie oczekujące", () => {
        const s = resolveFocusState([a("3", "CONFIRMED", 720), a("1", "COMPLETED", 540), a("2", "IN_PROGRESS", 600), a("4", "CONFIRMED", 780), a("5", "CONFIRMED", 840)]);
        expect(s.current?.id).toBe("2");
        expect(s.primary).toBe("CHECKOUT");
        expect(s.upNext.map((x) => x.id)).toEqual(["3", "4"]);
    });
    it("bez klienta w fotelu → Rozpocznij najbliższą", () => {
        const s = resolveFocusState([a("2", "CONFIRMED", 660), a("1", "CONFIRMED", 600), a("0", "CANCELLED", 540)]);
        expect(s).toMatchObject({ primary: "START", current: { id: "1" } });
        expect(s.upNext.map((x) => x.id)).toEqual(["2"]);
    });
    it("po rozliczeniu → Następny klient; bez kolejnych → NONE", () => {
        expect(resolveFocusState([a("1", "COMPLETED", 600), a("2", "CONFIRMED", 660)], "1")).toMatchObject({ primary: "NEXT", current: { id: "1" } });
        expect(resolveFocusState([a("1", "COMPLETED", 600)], "1")).toMatchObject({ primary: "NONE", current: { id: "1" } });
        expect(resolveFocusState([])).toEqual({ current: null, upNext: [], primary: "NONE" });
        expect(FOCUS_PRIMARY_LABEL.START).toBe("Rozpocznij wizytę");
    });
    it("wyjście przytrzymaniem: postęp 0–1", () => {
        expect(longPressProgress(0, 1500)).toBe(0);
        expect(longPressProgress(750, 1500)).toBe(0.5);
        expect(longPressProgress(5000, 1500)).toBe(1);
        expect(longPressProgress(-10, 1500)).toBe(0);
    });
});
