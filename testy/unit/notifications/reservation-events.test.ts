/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const db: any = vi.hoisted(() => {
    const db: any = {
        notificationCampaign: { updateMany: vi.fn(), findMany: vi.fn() },
        notificationDeliveryLog: { updateMany: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn(), create: vi.fn(), createMany: vi.fn(), findFirst: vi.fn() },
        notification: { createMany: vi.fn() },
        user: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        reservation: { findUnique: vi.fn() },
        salonSettings: { findUnique: vi.fn().mockResolvedValue(null) },
        $queryRaw: vi.fn(),
    };
    db.$transaction = vi.fn(async (ops: any) => (Array.isArray(ops) ? Promise.all(ops) : ops(db)));
    return db;
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn().mockResolvedValue({ id: "admin1" }) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn().mockResolvedValue(undefined) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { notifyEvent } from "@/lib/notifications/events";

beforeEach(() => {
    vi.clearAllMocks();
    db.notificationCampaign.updateMany.mockResolvedValue({ count: 0 });
    db.notificationDeliveryLog.updateMany.mockResolvedValue({ count: 0 });
    db.notificationCampaign.findMany.mockResolvedValue([]);
    db.user.findUnique.mockResolvedValue({ unsubscribeToken: "tok_abcdefghijklmnopq" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Powiadomienia o zdarzeniach rezerwacji (notifyEvent)", () => {
    const reservation = {
        id: "res1",
        startTime: new Date("2026-12-07T10:00:00Z"),
        totalPrice: 120,
        user: { id: "u1", fullName: "Jan Kowalski", email: "jan@x.pl", phonePrefix: "+48", phoneBody: "600100200", isGuest: false, isArchived: false },
        barber: { name: "Piotr", userId: "barberUser" },
        services: [{ service: { name: "Strzyżenie" } }],
    };

    it("in-app dla klienta i barbera + e-mail", async () => {
        vi.stubEnv("NODE_ENV", "production");
        db.reservation.findUnique.mockResolvedValue(reservation);
        (sendEmail as any).mockResolvedValue({ success: true, provider: "RESEND", messageId: "em_9" });

        const report = await notifyEvent("CANCELLED_BY_SALON", { reservationId: "res1", actorUserId: "admin1", reason: "Awaria" });

        expect(report).toEqual({ inApp: 2, email: "SENT" });
        const inApp = db.notification.createMany.mock.calls[0][0].data;
        expect(inApp.map((n: any) => n.userId)).toEqual(["u1", "barberUser"]);
        expect(inApp[0]).toMatchObject({ type: "CANCELLATION", message: expect.stringContaining("Awaria") });
        expect((sendEmail as any).mock.calls[0][0]).toMatchObject({ to: "jan@x.pl", subject: "Fresh Cut: Wizyta odwołana przez salon" });
        expect(db.notificationDeliveryLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ channel: "EMAIL_EVENT_CANCELLED_BY_SALON", status: "SENT", providerMessageId: "em_9" }) }));
    });

    it("barber nie dostaje powiadomienia o własnej akcji; gość bez konta – brak powiadomień klienta", async () => {
        db.reservation.findUnique.mockResolvedValue({ ...reservation, user: { ...reservation.user, isGuest: true, email: null } });
        const report = await notifyEvent("RESCHEDULED_BY_SALON", { reservationId: "res1", actorUserId: "barberUser" });
        expect(report.inApp).toBe(0);
        expect(sendEmail).not.toHaveBeenCalled();
    });

    it("błąd kanału nie rzuca (zmiana w bazie już zatwierdzona)", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        db.reservation.findUnique.mockRejectedValue(new Error("db down"));
        await expect(notifyEvent("BOOKED", { reservationId: "res1" })).resolves.toEqual({ inApp: 0, email: "NONE" });
    });
});
