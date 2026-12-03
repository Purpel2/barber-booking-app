/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { getSalonSettings, updateSalonSettings } from "@/app/admin/settings/actions";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        salonSettings: {
            findUnique: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            upsert: vi.fn(),
        },
    };
    return { prisma: mockPrisma };
});

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn().mockResolvedValue({ id: "admin-user-1", role: "ADMIN" }),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

import { prisma } from "@/lib/prisma";

describe("Ustawienia salonu (SalonSettings)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("getSalonSettings", () => {
        it("tworzy i zwraca domyślne ustawienia (DEFAULT_SETTINGS) gdy baza danych jest pusta", async () => {
            (prisma.salonSettings.findUnique as any).mockResolvedValue(null);
            (prisma.salonSettings.create as any).mockResolvedValue({
                id: "default",
                companyName: "Fresh Cut Barbershop",
                nip: "5252819283",
                regon: "142384910",
                addressStreet: "ul. Marszałkowska 10/2",
                addressCity: "Warszawa",
                addressPostalCode: "00-001",
                phoneContact: "+48 22 123 45 67",
                emailContact: "kontakt@freshcut.pl",
                logoUrl: null,
                mapUrl: "https://maps.google.com",
                bookingHorizonDays: 30,
                minBookingHoursAhead: 1,
                pendingPaymentTimeoutMin: 15,
                minCancelHours: 24,
                salonOpenTime: "09:00",
                salonCloseTime: "20:00",
                defaultBreakStart: "14:00",
                defaultBreakEnd: "15:00",
                allowOnSitePayment: true,
                allowOnlinePayment: true,
                enforceOnlineOnStrikes: true,
                maxNoShowStrikes: 3,
                noShowExpirationDays: 60,
                autoUnblockOnClear: true,
                vipDiscountEnabled: true,
                termsOfService: "Regulamin świadczenia usług Fresh Cut Barbershop.",
                privacyPolicy: "Polityka prywatności zgodna z RODO Fresh Cut Barbershop.",
                cancellationPolicy: "Zasady bezpłatnego odwołania do 24 godzin przed wizytą.",
                moduleVipClubEnabled: true,
                moduleBroadcastEnabled: true,
                moduleReviewsEnabled: true,
                updatedAt: new Date("2026-10-26T10:00:00Z"),
            });

            const result = await getSalonSettings();

            expect(result).toBeDefined();
            expect(result.companyName).toBe("Fresh Cut Barbershop");
            expect(result.nip).toBe("5252819283");
            expect(result.minBookingHoursAhead).toBe(1);
            expect(result.pendingPaymentTimeoutMin).toBe(15);
            expect(result.bookingHorizonDays).toBe(30);
            expect(result.moduleVipClubEnabled).toBe(true);
            expect(prisma.salonSettings.create).toHaveBeenCalled();
        });

        it("mapuje istniejące ustawienia z bazy z pełnymi danymi firmy i flagami modułów", async () => {
            (prisma.salonSettings.findUnique as any).mockResolvedValue({
                id: "default",
                companyName: "Fresh Cut Barber Hub",
                nip: "9999999999",
                regon: "888888888",
                addressStreet: "ul. Nowy Świat 5",
                addressCity: "Warszawa",
                addressPostalCode: "00-020",
                phoneContact: "+48 22 999 88 77",
                emailContact: "hub@freshcut.pl",
                logoUrl: "https://freshcut.pl/logo.png",
                mapUrl: "https://maps.google.com/?cid=123",
                bookingHorizonDays: 45,
                minBookingHoursAhead: 2,
                pendingPaymentTimeoutMin: 20,
                minCancelHours: 12,
                salonOpenTime: "08:30",
                salonCloseTime: "20:30",
                defaultBreakStart: "13:00",
                defaultBreakEnd: "14:00",
                allowOnSitePayment: true,
                allowOnlinePayment: true,
                enforceOnlineOnStrikes: true,
                maxNoShowStrikes: 3,
                noShowExpirationDays: 90,
                autoUnblockOnClear: true,
                vipDiscountEnabled: true,
                termsOfService: "Regulamin testowy",
                privacyPolicy: "RODO klauzula testowa",
                cancellationPolicy: "Zasady anulacji 12h",
                moduleVipClubEnabled: false,
                moduleBroadcastEnabled: true,
                moduleReviewsEnabled: true,
                updatedAt: new Date("2026-10-26T12:00:00Z"),
            });

            const result = await getSalonSettings();

            expect(result.id).toBe("default");
            expect(result.companyName).toBe("Fresh Cut Barber Hub");
            expect(result.nip).toBe("9999999999");
            expect(result.mapUrl).toBe("https://maps.google.com/?cid=123");
            expect(result.bookingHorizonDays).toBe(45);
            expect(result.minBookingHoursAhead).toBe(2);
            expect(result.pendingPaymentTimeoutMin).toBe(20);
            expect(result.noShowExpirationDays).toBe(90);
            expect(result.moduleVipClubEnabled).toBe(false);
            expect(result.termsOfService).toBe("Regulamin testowy");
        });
    });

    describe("updateSalonSettings", () => {
        it("odrzuca aktualizację gdy użytkownik nie posiada uprawnienia MANAGE_SETTINGS", async () => {
            (assertPermission as any).mockRejectedValueOnce(new Error("Brak uprawnień"));

            const res = await updateSalonSettings({
                companyName: "Nieuprawniona próba",
            });

            expect(res.error).toBe("Brak uprawnień");
            expect(prisma.salonSettings.upsert).not.toHaveBeenCalled();
        });

        it("aktualizuje rekord ustawień dla pól firmy, regulaminów i flag modułów przez upsert", async () => {
            (prisma.salonSettings.upsert as any).mockResolvedValue({
                id: "default",
                companyName: "Fresh Cut Barbershop Zaktualizowany",
                nip: "5252819283",
                mapUrl: "https://maps.google.com/?q=freshcut",
                termsOfService: "Nowy regulamin 2026",
                moduleVipClubEnabled: false,
                noShowExpirationDays: 45,
                updatedAt: new Date("2026-10-26T14:00:00Z"),
            });

            const res = await updateSalonSettings({
                companyName: "Fresh Cut Barbershop Zaktualizowany",
                nip: "5252819283",
                mapUrl: "https://maps.google.com/?q=freshcut",
                termsOfService: "Nowy regulamin 2026",
                moduleVipClubEnabled: false,
                noShowExpirationDays: 45,
            });

            expect(res.success).toBe(true);
            expect(prisma.salonSettings.upsert).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "default" },
                    update: expect.objectContaining({
                        companyName: "Fresh Cut Barbershop Zaktualizowany",
                        nip: "5252819283",
                        mapUrl: "https://maps.google.com/?q=freshcut",
                        termsOfService: "Nowy regulamin 2026",
                        moduleVipClubEnabled: false,
                        noShowExpirationDays: 45,
                    }),
                })
            );
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    userId: "admin-user-1",
                    action: "SALON_SETTINGS_UPDATED",
                    entity: "SalonSettings",
                    entityId: "default",
                })
            );
        });
    });
});
