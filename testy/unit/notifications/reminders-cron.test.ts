/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        reservation: {
            findMany: vi.fn(),
        },
        notification: {
            create: vi.fn(),
        },
        notificationDeliveryLog: {
            findMany: vi.fn(),
            create: vi.fn(),
        },
    },
}));

vi.mock("@/lib/notifications/reminder-rules", () => ({
    loadReminderRules: vi.fn().mockResolvedValue({
        reminderHoursBefore: 2,
        followUpHoursAfter: 2,
        vipExpiryDaysBefore: 3,
        sendEmailConfirmations: true,
        sendInAppAlerts: true,
    }),
}));

vi.mock("@/lib/notifications/email-dispatcher", () => ({
    sendEmail: vi.fn().mockResolvedValue({
        success: true,
        provider: "MOCK",
        messageId: "mock-email-123",
    }),
}));

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import {
    processAppointmentReminders,
    formatAppointmentDateTime,
    generateReminderEmailHtml,
} from "@/lib/cron/reminders";
import { GET, POST } from "@/app/api/cron/reminders/route";

describe("Cron przypomnień o wizytach (/api/cron/reminders)", () => {
    const originalEnv = process.env;

    beforeEach(() => {
        vi.clearAllMocks();
        process.env = { ...originalEnv };
    });

    describe("1. Generowanie Treści i Szablonów", () => {
        it("formatuje datę i godzinę po polsku", () => {
            const date = new Date("2026-10-27T14:30:00.000Z");
            const res = formatAppointmentDateTime(date);
            expect(res.timeStr).toMatch(/\d{2}:\d{2}/);
            expect(res.fullStr).toContain("o godz.");
        });

        it("generuje responsywny szablon e-mail z danymi salonu i wizyty", () => {
            const html = generateReminderEmailHtml({
                customerName: "Marek Testowy",
                barberName: "Kamil Barber",
                serviceNames: "Strzyżenie Brody, Combo",
                totalPrice: 150,
                dateTimeStr: "wtorek, 27 października o godz. 14:00",
                reminderType: "24H",
                salon: { name: "Fresh Cut Barbershop", address: "al. Grunwaldzka 238A, 80-266 Gdańsk", phone: "+48 58 555 23 80" },
            });

            expect(html).toContain("Marek Testowy");
            expect(html).toContain("Kamil Barber");
            expect(html).toContain("Strzyżenie Brody, Combo");
            expect(html).toContain("150.00 zł");
            expect(html).toContain("Fresh Cut Barbershop");
            expect(html).toContain("al. Grunwaldzka 238A, 80-266 Gdańsk");
            expect(html).not.toContain("Marszałkowska");
        });
    });

    describe("2. Silnik Przypomnień (processAppointmentReminders)", () => {
        const baseNow = new Date("2026-10-26T12:00:00.000Z");

        it("kwalifikuje wizytę 24h przed i wysyła e-mail + in-app", async () => {
            const res24hTime = new Date(baseNow.getTime() + 24 * 60 * 60 * 1000);

            (prisma.reservation.findMany as any).mockResolvedValue([
                {
                    id: "res-24h",
                    userId: "user-1",
                    startTime: res24hTime,
                    totalPrice: 120,
                    user: {
                        id: "user-1",
                        fullName: "Adam Kowalski",
                        email: "adam@example.com",
                        phonePrefix: "+48",
                        phoneBody: "600700800",
                    },
                    barber: { id: "barber-1", name: "Piotr Fresh" },
                    services: [
                        { service: { name: "Strzyżenie Męskie" } },
                    ],
                },
            ]);

            (prisma.notificationDeliveryLog.findMany as any).mockResolvedValue([]);

            const result = await processAppointmentReminders({ targetTime: baseNow });

            expect(result.processedCount).toBe(1);
            expect(result.reminders24hCount).toBe(1);
            expect(result.reminders2hCount).toBe(0);

            expect(sendEmail).toHaveBeenCalledWith(
                expect.objectContaining({
                    to: "adam@example.com",
                    subject: expect.stringContaining("Fresh Cut: Przypomnienie o wizycie jutro"),
                })
            );

            expect(prisma.notification.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    userId: "user-1",
                    type: "APPOINTMENT",
                    linkUrl: "/profile/appointments",
                }),
            });

            expect(prisma.notificationDeliveryLog.create).toHaveBeenCalledTimes(2);
            expect(prisma.notificationDeliveryLog.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        referenceId: "res-24h",
                        channel: "EMAIL_REMINDER_24H",
                        status: "SENT",
                        providerMessageId: "mock-email-123",
                    }),
                })
            );
        });

        it("kwalifikuje wizytę 2h przed terminem do okna 2H", async () => {
            const res2hTime = new Date(baseNow.getTime() + 2 * 60 * 60 * 1000);

            (prisma.reservation.findMany as any).mockResolvedValue([
                {
                    id: "res-2h",
                    userId: "user-2",
                    startTime: res2hTime,
                    totalPrice: 80,
                    user: {
                        id: "user-2",
                        fullName: "Tomasz Nowak",
                        email: "tomasz@example.com",
                        phonePrefix: "+48",
                        phoneBody: "500100200",
                    },
                    barber: { id: "barber-2", name: "Michał Cut" },
                    services: [{ service: { name: "Golenie Brzytwą" } }],
                },
            ]);

            (prisma.notificationDeliveryLog.findMany as any).mockResolvedValue([]);

            const result = await processAppointmentReminders({ targetTime: baseNow });

            expect(result.processedCount).toBe(1);
            expect(result.reminders2hCount).toBe(1);

            expect(sendEmail).toHaveBeenCalledWith(
                expect.objectContaining({
                    to: "tomasz@example.com",
                    subject: expect.stringContaining("za 2 godziny"),
                })
            );
        });

        it("zapewnia idempotentność: pomija kanały już zarejestrowane w NotificationDeliveryLog", async () => {
            const res24hTime = new Date(baseNow.getTime() + 24 * 60 * 60 * 1000);

            (prisma.reservation.findMany as any).mockResolvedValue([
                {
                    id: "res-already-sent",
                    userId: "user-3",
                    startTime: res24hTime,
                    totalPrice: 100,
                    user: {
                        id: "user-3",
                        fullName: "Janusz",
                        email: "janusz@example.com",
                        phonePrefix: "+48",
                        phoneBody: "555666777",
                    },
                    barber: { id: "b1", name: "Barber" },
                    services: [],
                },
            ]);

            (prisma.notificationDeliveryLog.findMany as any).mockResolvedValue([
                { channel: "EMAIL_REMINDER_24H" },
                { channel: "IN_APP_REMINDER_24H" },
            ]);

            const result = await processAppointmentReminders({ targetTime: baseNow });

            expect(result.processedCount).toBe(1);
            expect(result.details[0].channelsSent).toHaveLength(0);
            expect(result.details[0].channelsSkipped.length).toBeGreaterThanOrEqual(2);

            expect(sendEmail).not.toHaveBeenCalled();
            expect(prisma.notification.create).not.toHaveBeenCalled();
        });
    });

    describe("3. Autoryzacja i Obsługa Endpointu Cron (/api/cron/reminders)", () => {
        it("odrzuca żądanie bez poprawnego CRON_SECRET gdy sekret jest skonfigurowany", async () => {
            process.env.CRON_SECRET = "super-tajny-cron-secret";

            const reqUnauthorized = new NextRequest("http://localhost:3000/api/cron/reminders", {
                method: "GET",
            });
            const res1 = await GET(reqUnauthorized);
            expect(res1.status).toBe(401);

            const reqWrongSecret = new NextRequest("http://localhost:3000/api/cron/reminders", {
                method: "POST",
                headers: {
                    authorization: "Bearer zly-secret",
                },
            });
            const res2 = await POST(reqWrongSecret);
            expect(res2.status).toBe(401);
        });

        it("akceptuje autoryzację przez nagłówek Authorization: Bearer <CRON_SECRET>", async () => {
            process.env.CRON_SECRET = "super-tajny-cron-secret";
            (prisma.reservation.findMany as any).mockResolvedValue([]);

            const req = new NextRequest("http://localhost:3000/api/cron/reminders", {
                method: "GET",
                headers: {
                    authorization: "Bearer super-tajny-cron-secret",
                },
            });

            const res = await GET(req);
            expect(res.status).toBe(200);
            const data = await res.json();
            expect(data.success).toBe(true);
            expect(data.result).toBeDefined();
        });

        it("odrzuca nagłówek x-cron-secret (tylko Authorization: Bearer)", async () => {
            process.env.CRON_SECRET = "super-tajny-cron-secret";
            (prisma.reservation.findMany as any).mockResolvedValue([]);

            const req = new NextRequest("http://localhost:3000/api/cron/reminders", {
                method: "POST",
                headers: {
                    "x-cron-secret": "super-tajny-cron-secret",
                },
            });

            const res = await POST(req);
            expect(res.status).toBe(401);
        });

        it("odrzuca sekret w adresie URL (?secret= trafia do logów proxy)", async () => {
            process.env.CRON_SECRET = "super-tajny-cron-secret";
            (prisma.reservation.findMany as any).mockResolvedValue([]);

            const req = new NextRequest("http://localhost:3000/api/cron/reminders?secret=super-tajny-cron-secret", {
                method: "GET",
            });

            const res = await GET(req);
            expect(res.status).toBe(401);
        });

        it("bez CRON_SECRET endpoint jest zamknięty także poza produkcją", async () => {
            delete process.env.CRON_SECRET;
            vi.spyOn(console, "error").mockImplementation(() => {});
            const req = new NextRequest("http://localhost:3000/api/cron/reminders", { method: "GET", headers: { authorization: "Bearer cokolwiek" } });
            const res = await GET(req);
            expect(res.status).toBe(401);
        });
    });
});
