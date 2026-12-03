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

import { defaultStaffSettings, parseStaffSettings, privacyBehaviour, staffCategoryForReservationEvent, wantsStaffNotification } from "@/lib/staff/settings";
import { notifyStaffUser } from "@/lib/staff/notify-staff";
import { notifyEvent } from "@/lib/notifications/events";
import { saveStaffSettingsAction } from "@/app/staff/settings/actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.staffUser.current = { id: "u_barber", role: "STAFF", barber: { id: "b1" } };
    h.sendEmail.mockResolvedValue({ success: true, provider: "MOCK", messageId: "m1" });
    h.removeFile.mockResolvedValue(true);
});

describe("Ustawienia stanowiska", () => {
    it("brak / uszkodzone dane = domyślne; nieznane pola odrzucone", () => {
        expect(parseStaffSettings(null)).toEqual(defaultStaffSettings());
        expect(parseStaffSettings("x")).toEqual(defaultStaffSettings());
        const s = parseStaffSettings({ notifications: { BOOKINGS: { email: true, inApp: "tak" }, HACK: { inApp: false } }, privacyDefault: "NOPE", stationModeDefault: true, extra: 1 });
        expect(s.notifications.BOOKINGS).toEqual({ inApp: true, email: true });
        expect(s.privacyDefault).toBe("AUTO");
        expect(s.stationModeDefault).toBe(true);
        expect(s).not.toHaveProperty("extra");
        expect(s.notifications).not.toHaveProperty("HACK");
    });
    it("domyślnie: wszystko w aplikacji, e-mail tylko przy zmianach", () => {
        expect(wantsStaffNotification(null, "BOOKINGS", "inApp")).toBe(true);
        expect(wantsStaffNotification(null, "BOOKINGS", "email")).toBe(false);
        expect(wantsStaffNotification(null, "CHANGES", "email")).toBe(true);
        expect(staffCategoryForReservationEvent("PAID")).toBe("BOOKINGS");
        expect(staffCategoryForReservationEvent("CANCELLED_BY_CLIENT")).toBe("CHANGES");
    });
    it("maskowanie kwot wg ustawienia", () => {
        expect(privacyBehaviour("AUTO", false)).toEqual({ initiallyMasked: false, autoRemask: false });
        expect(privacyBehaviour("AUTO", true)).toEqual({ initiallyMasked: true, autoRemask: true });
        expect(privacyBehaviour("ALWAYS_MASKED", false)).toEqual({ initiallyMasked: true, autoRemask: true });
        expect(privacyBehaviour("VISIBLE", true)).toEqual({ initiallyMasked: false, autoRemask: false });
    });
    it("zapis przechodzi przez parser (własne konto)", async () => {
        h.db.user.findUnique.mockResolvedValue({ staffSettings: null });
        const res = await saveStaffSettingsAction({ ...defaultStaffSettings(), privacyDefault: "VISIBLE", evil: true } as any);
        expect(res.success).toBe(true);
        const data = h.db.user.update.mock.calls[0][0];
        expect(data.where).toEqual({ id: "u_barber" });
        expect(data.data.staffSettings.privacyDefault).toBe("VISIBLE");
        expect(data.data.staffSettings).not.toHaveProperty("evil");
    });
});

describe("Powiadomienia pracownika według ustawień", () => {
    it("w aplikacji i e-mail tylko w włączonych kanałach", async () => {
        h.db.user.findUnique.mockResolvedValue({ email: "b@x.pl", isArchived: false, staffSettings: { notifications: { SCHEDULE: { inApp: false, email: true } } } });
        const res = await notifyStaffUser({ userId: "u_barber", category: "SCHEDULE", title: "T", message: "M", linkUrl: "/staff/schedule" });
        expect(res).toEqual({ inApp: false, email: true });
        expect(h.db.notification.create).not.toHaveBeenCalled();
        expect(h.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "b@x.pl", subject: "Fresh Cut: T" }));
    });
    it("zarchiwizowane konto nie dostaje nic", async () => {
        h.db.user.findUnique.mockResolvedValue({ email: "b@x.pl", isArchived: true, staffSettings: null });
        expect(await notifyStaffUser({ userId: "u", category: "BOOKINGS", title: "T", message: "M", linkUrl: "/" })).toEqual({ inApp: false, email: false });
    });

    const reservation = (barberUser: any) => ({
        id: "res1",
        startTime: new Date("2026-12-07T10:00:00Z"),
        totalPrice: 120,
        user: { id: "u1", fullName: "Jan", email: null, phonePrefix: "+48", phoneBody: null, isGuest: false, isArchived: false },
        barber: { name: "Piotr", userId: "u_barber", user: barberUser },
        services: [],
    });
    it("zdarzenie rezerwacji: barber z wyłączonymi rezerwacjami w aplikacji nie dostaje powiadomienia", async () => {
        h.db.reservation.findUnique.mockResolvedValue(reservation({ email: "p@x.pl", staffSettings: { notifications: { BOOKINGS: { inApp: false, email: false } } } }));
        const report = await notifyEvent("BOOKED", { reservationId: "res1" });
        expect(report.inApp).toBe(1);
        expect(h.db.notification.createMany.mock.calls[0][0].data.map((n: any) => n.userId)).toEqual(["u1"]);
        expect(h.sendEmail).not.toHaveBeenCalled();
    });
    it("odwołanie: barber dostaje e-mail (domyślnie włączony dla zmian)", async () => {
        h.db.reservation.findUnique.mockResolvedValue(reservation({ email: "p@x.pl", staffSettings: null }));
        await notifyEvent("CANCELLED_BY_CLIENT", { reservationId: "res1" });
        expect(h.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "p@x.pl", subject: "Fresh Cut: Klient odwołał wizytę" }));
        expect(h.db.notificationDeliveryLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ channel: "EMAIL_STAFF_CANCELLED_BY_CLIENT" }) }));
    });
});
