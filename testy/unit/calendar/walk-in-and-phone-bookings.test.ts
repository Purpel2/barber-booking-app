import { describe, it, expect, vi, beforeEach } from "vitest";
import { createManualAppointment } from "@/app/admin/calendar/actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import * as blockedSlotsModule from "@/lib/calendar/blocked-slots";
import * as auditLoggerModule from "@/lib/admin/audit-logger";
import * as transactionsModule from "@/lib/finance/transactions";
import * as schedulesModule from "@/lib/staff/schedules";
import * as openingHoursModule from "@/lib/settings/opening-hours";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";

type MockBarber = {
    id: string;
    name: string;
    isActive: boolean;
    breakStartMinute?: number | null;
    breakEndMinute?: number | null;
    schedules?: { dayOfWeek: number; startMinute: number; endMinute: number; isWorking: boolean }[];
};

/** Grafik dnia z zamockowanego barbera – ta sama reguła (resolveDailySchedule) co w produkcji, bez ograniczeń godzin otwarcia. */
async function dailyFromMockedBarber(barberId: string, dateStr: string) {
    const b = (await prisma.barber.findUnique({ where: { id: barberId } })) as unknown as MockBarber | null;
    const dow = isoDayOfWeekFromKey(dateStr);
    const weekly = b?.schedules?.find((x) => x.dayOfWeek === dow) ?? null;
    return schedulesModule.resolveDailySchedule({
        barberId,
        dateStr,
        barber: b ? { id: b.id, name: b.name, isActive: b.isActive, breakStartMinute: b.breakStartMinute ?? null, breakEndMinute: b.breakEndMinute ?? null } : null,
        dayOffs: [],
        substitution: null,
        dayOverride: null,
        weeklySchedule: weekly ? { ...weekly, breaks: [] } : null,
        openingHours: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, isOpen: true, openMinute: 0, closeMinute: 1440 })),
    });
}

vi.mock("@/lib/prisma", () => ({
    prisma: {
        promotion: { findMany: vi.fn().mockResolvedValue([]) },
        service: {
            findMany: vi.fn(),
        },
        barber: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
        },
        chair: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
        },
        user: {
            findUnique: vi.fn(),
            findFirst: vi.fn(),
            create: vi.fn(),
        },
        reservation: {
            findFirst: vi.fn(),
            create: vi.fn(),
        },
        barberDayOff: {
            findFirst: vi.fn(),
        },
        barberDayOverride: {
            findUnique: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
        },
        discountCode: { findUnique: vi.fn() },
        discountCodeRedemption: { count: vi.fn() },
        auditLog: {
            create: vi.fn(),
        },
        transaction: {
            findUnique: vi.fn(),
            create: vi.fn(),
        },
        $transaction: vi.fn(),
    },
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Wizyty walk-in, telefoniczne i gości bez konta", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue({
            id: "admin-user-1",
            email: "admin@freshcut.pl",
            firstName: "Admin",
            lastName: "Barbershop",
            fullName: "Admin Barbershop",
            role: "ADMIN",
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
        });

        vi.spyOn(schedulesModule, "getBarberDailySchedule").mockImplementation(dailyFromMockedBarber);

        vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => {
            const mockTx = {
                $executeRaw: vi.fn().mockResolvedValue(1),
                service: prisma.service,
                barber: prisma.barber,
                chair: prisma.chair,
                user: prisma.user,
                reservation: prisma.reservation,
                barberDayOff: prisma.barberDayOff,
                barberDayOverride: prisma.barberDayOverride,
                discountCode: prisma.discountCode,
                discountCodeRedemption: prisma.discountCodeRedemption,
                auditLog: prisma.auditLog,
                transaction: prisma.transaction,
            };
            return (callback as (tx: unknown) => Promise<unknown>)(mockTx);
        });
    });

    describe("1. Walidacja kolizji i harmonogramu wewnątrz transakcji pod lockiem", () => {
        it("odrzuca rezerwację, jeśli fryzjer nie pracuje w ten dzień tygodnia", async () => {
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie", duration: 30, price: 80, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                schedules: [
                    { dayOfWeek: 7, startMinute: 480, endMinute: 1080, isWorking: false },
                ],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            const res = await createManualAppointment({
                date: "2026-11-01",
                time: "10:00",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "guest",
                guestCustomer: { name: "Klient z ulicy" },
                paymentMethod: "ON_SITE",
                isPaid: false,
            });

            expect(res.error).toContain("nie pracuje w tym dniu");
            expect("code" in res && res.code).toBe("OUT_OF_HOURS");
        });

        it("odrzuca rezerwację nachodzącą na przerwę obiadową fryzjera", async () => {
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie Brody", duration: 30, price: 60, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [
                    { dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true },
                ],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            const res = await createManualAppointment({
                date: "2026-10-28",
                time: "12:15",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "guest",
                paymentMethod: "ON_SITE",
                isPaid: false,
            });

            expect(res.error).toContain("nachodzi na przerwę fryzjera");
            expect(res.error).toContain("12:00 - 12:30");
        });

        it("odrzuca rezerwację w przypadku kolizji z inną wizytą fryzjera", async () => {
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie", duration: 45, price: 90, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [
                    { dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true },
                ],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            vi.mocked(prisma.reservation.findFirst).mockResolvedValue({
                id: "res-collision-1",
                user: { fullName: "Tomasz Klient" },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findFirst>>);

            const res = await createManualAppointment({
                date: "2026-10-28",
                time: "10:00",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "guest",
                paymentMethod: "ON_SITE",
                isPaid: false,
            });

            expect(res.error).toContain("Kolizja terminów!");
            expect(res.error).toContain("Tomasz Klient");
        });

        it("Barber = Fotel: nie sprawdza kolizji fotela i nie zapisuje chairId", async () => {
            vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie", duration: 30, price: 80, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                defaultChairId: "ch2",
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.user.create).mockResolvedValue({
                id: "guest-chairless",
                isGuest: true,
            } as unknown as Awaited<ReturnType<typeof prisma.user.create>>);
            vi.mocked(prisma.reservation.create).mockResolvedValue({
                id: "res-chairless",
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.create>>);

            const res = await createManualAppointment({
                date: "2026-10-28",
                time: "14:00",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "guest",
                paymentMethod: "ON_SITE",
                isPaid: false,
            });

            expect(res.error).toBeUndefined();
            expect(prisma.chair.findUnique).not.toHaveBeenCalled();
            expect(prisma.reservation.findFirst).toHaveBeenCalledTimes(1);
            const createArg = vi.mocked(prisma.reservation.create).mock.calls[0][0] as { data: Record<string, unknown> };
            expect(createArg.data).not.toHaveProperty("chairId");
        });
    });

    describe("2. Obsługa klienta Gość / Walk-in z ulicy", () => {
        it("tworzy konto gościa z isGuest=true i email=null (bez fałszywych adresów *.local)", async () => {
            const auditSpy = vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();

            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie Klasyczne", duration: 30, price: 90, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            vi.mocked(prisma.user.findFirst).mockResolvedValue(null);

            vi.mocked(prisma.user.create).mockResolvedValue({
                id: "guest-user-1",
                firstName: "Marek",
                lastName: "",
                fullName: "Marek",
                phonePrefix: "+48",
                phoneBody: "501234567",
                email: null,
                role: "USER",
                isGuest: true,
            } as unknown as Awaited<ReturnType<typeof prisma.user.create>>);

            vi.mocked(prisma.reservation.create).mockResolvedValue({
                id: "new-res-walkin-1",
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.create>>);

            const res = await createManualAppointment({
                date: "2026-10-28",
                time: "10:30",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "guest",
                guestCustomer: {
                    name: "Marek",
                    phone: "+48 501 234 567",
                },
                paymentMethod: "ON_SITE",
                isPaid: false,
                source: "WALK_IN",
            });

            expect(res.error).toBeUndefined();
            if ("success" in res) {
                expect(res.error).toBeUndefined();
            if ("success" in res) {
                expect(res.success).toBe(true);
            }
                expect(res.reservationId).toBe("new-res-walkin-1");
            }

            expect(prisma.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        firstName: "Marek",
                        isGuest: true,
                        phoneBody: "501234567",
                        email: null,
                    }),
                })
            );

            expect(prisma.user.findFirst).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { phoneBody: "501234567", isArchived: false, deletedAt: null },
                })
            );

            expect(auditSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "APPOINTMENT_WALK_IN_CREATED",
                    entity: "Reservation",
                    reason: "Wizyta Walk-in (Klient z ulicy)",
                })
            );
        });

        it("automatycznie powiązuje wizytę z istniejącym klientem po numerze telefonu", async () => {
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Broda", duration: 20, price: 50, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            vi.mocked(prisma.user.findFirst).mockResolvedValue({
                id: "existing-matched-client",
                fullName: "Kamil Stały",
                phoneBody: "600700800",
                isGuest: false,
            } as unknown as Awaited<ReturnType<typeof prisma.user.findFirst>>);

            vi.mocked(prisma.reservation.create).mockResolvedValue({
                id: "res-matched-1",
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.create>>);

            const res = await createManualAppointment({
                date: "2026-10-28",
                time: "15:00",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "guest",
                guestCustomer: {
                    name: "Kamil",
                    phone: "600-700-800",
                },
                paymentMethod: "ON_SITE",
                isPaid: false,
            });

            expect(res.error).toBeUndefined();
            if ("success" in res) {
                expect(res.success).toBe(true);
            }
            expect(prisma.user.create).not.toHaveBeenCalled();
            expect(prisma.reservation.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        userId: "existing-matched-client",
                    }),
                })
            );
        });
    });

    describe("2b. Nowy klient bez e-maila", () => {
        it("tworzy rekord gościa (isGuest=true, email=null), gdy recepcja nie poda e-maila", async () => {
            vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie", duration: 30, price: 90, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);
            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);
            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });
            vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.user.create).mockResolvedValue({
                id: "new-no-email",
                isGuest: true,
            } as unknown as Awaited<ReturnType<typeof prisma.user.create>>);
            vi.mocked(prisma.reservation.create).mockResolvedValue({
                id: "res-new-no-email",
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.create>>);

            const res = await createManualAppointment({
                date: "2026-10-28",
                time: "09:00",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "new",
                newCustomer: { firstName: "Tomasz", lastName: "Wiśniewski", phone: "0048 512 345 678" },
                paymentMethod: "ON_SITE",
                isPaid: false,
                source: "PHONE",
            });

            expect(res.error).toBeUndefined();
            expect(prisma.user.findUnique).not.toHaveBeenCalled();
            expect(prisma.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        firstName: "Tomasz",
                        lastName: "Wiśniewski",
                        phoneBody: "512345678",
                        email: null,
                        isGuest: true,
                    }),
                })
            );
        });
    });

    describe("3. Płatność na miejscu (POS) i generowanie Transakcji", () => {
        it("automatycznie rejestruje wpis Transaction gdy wizyta zostaje oznaczona jako opłacona", async () => {
            const ensureTrxSpy = vi.spyOn(transactionsModule, "ensureAppointmentTransaction").mockResolvedValue({
                id: "trx-100",
                number: "TX-2026-0001",
            } as unknown as Awaited<ReturnType<typeof transactionsModule.ensureAppointmentTransaction>>);

            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Combo", duration: 60, price: 140, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            vi.mocked(prisma.user.findFirst).mockResolvedValue({
                id: "u-pos-1",
                isGuest: true,
            } as unknown as Awaited<ReturnType<typeof prisma.user.findFirst>>);

            vi.mocked(prisma.reservation.create).mockResolvedValue({
                id: "res-paid-1",
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.create>>);

            const res = await createManualAppointment({
                date: "2026-10-28",
                time: "11:00",
                barberId: "b1",
                serviceIds: ["s1"],
                customerType: "guest",
                guestCustomer: { name: "Klient POS", phone: "555666777" },
                paymentMethod: "ON_SITE",
                isPaid: true,
                source: "WALK_IN",
            });

            expect(res.error).toBeUndefined();
            if ("success" in res) {
                expect(res.success).toBe(true);
            }

            expect(ensureTrxSpy).toHaveBeenCalledWith(
                "res-paid-1",
                expect.objectContaining({
                    paymentMethod: "ON_SITE",
                    paymentType: "CASH",
                })
            );
        });
    });

    describe("4. walk-in po końcu zmiany (nadgodziny)", () => {
        const arrange = (closeMinute = 1200) => {
            vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();
            vi.spyOn(openingHoursModule, "getSalonOpeningHours").mockResolvedValue(
                [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, isOpen: true, openMinute: 480, closeMinute }))
            );
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie", duration: 45, price: 90, bufferTime: 0, isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);
            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);
            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({ isHoliday: false, holidayName: null, blockedRanges: [] });
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.user.create).mockResolvedValue({ id: "g1", isGuest: true } as unknown as Awaited<ReturnType<typeof prisma.user.create>>);
            vi.mocked(prisma.reservation.create).mockResolvedValue({ id: "res-ot" } as unknown as Awaited<ReturnType<typeof prisma.reservation.create>>);
            vi.mocked(prisma.barberDayOverride.findUnique).mockResolvedValue(null);
        };
        const input = { date: "2026-10-28", time: "17:30", barberId: "b1", serviceIds: ["s1"], customerType: "guest" as const, paymentMethod: "ON_SITE" as const, isPaid: false, source: "WALK_IN" as const };

        it("bez potwierdzenia: OUT_OF_HOURS, zmiana bez zmian", async () => {
            arrange();
            const res = await createManualAppointment(input);
            expect("code" in res && res.code).toBe("OUT_OF_HOURS");
            expect(prisma.barberDayOverride.create).not.toHaveBeenCalled();
        });

        it("z potwierdzeniem: wizyta zapisana, zmiana wydłużona do końca wizyty (18:15) i wpis w audycie", async () => {
            arrange();
            const res = await createManualAppointment({ ...input, extendShiftToFit: true });
            expect(res.error).toBeUndefined();
            expect(prisma.barberDayOverride.create).toHaveBeenCalledWith({
                data: { barberId: "b1", date: "2026-10-28", isWorking: true, startMinute: 480, endMinute: 1095 },
            });
            expect(auditLoggerModule.recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({ action: "SHIFT_EXTENDED_FOR_WALK_IN", newValues: expect.objectContaining({ endMinute: 1095, overtimeMinutes: 15 }) })
            );
        });

        it("istniejący wyjątek dnia: tylko przesunięcie końca (przerwy zostają, bez etykiety szablonu)", async () => {
            arrange();
            vi.mocked(prisma.barberDayOverride.findUnique).mockResolvedValue({ id: "ov1", endMinute: 1080 } as unknown as Awaited<ReturnType<typeof prisma.barberDayOverride.findUnique>>);
            await createManualAppointment({ ...input, extendShiftToFit: true });
            expect(prisma.barberDayOverride.update).toHaveBeenCalledWith({ where: { id: "ov1" }, data: { isWorking: true, endMinute: 1095, templateId: null } });
        });

        it("zmiana już minęła (start 18:10): cała wizyta w nadgodzinach, zmiana do 18:55", async () => {
            arrange();
            const res = await createManualAppointment({ ...input, time: "18:10", extendShiftToFit: true });
            expect(res.error).toBeUndefined();
            expect(prisma.barberDayOverride.create).toHaveBeenCalledWith({
                data: { barberId: "b1", date: "2026-10-28", isWorking: true, startMinute: 480, endMinute: 1135 },
            });
        });

        it("po zamknięciu salonu – twarda granica mimo potwierdzenia", async () => {
            arrange(1085);
            const res = await createManualAppointment({ ...input, extendShiftToFit: true });
            expect(res.error).toContain("po zamknięciu salonu");
            expect(prisma.reservation.create).not.toHaveBeenCalled();
        });
    });

    describe("5. kod rabatowy w „Nowej wizycie” (recepcja)", () => {
        const arrange = () => {
            vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();
            vi.mocked(prisma.service.findMany).mockResolvedValue([
                { id: "s1", name: "Strzyżenie", duration: 30, price: 100, bufferTime: 0, isActive: true, category: "HAIR" },
            ] as unknown as Awaited<ReturnType<typeof prisma.service.findMany>>);
            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);
            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({ isHoliday: false, holidayName: null, blockedRanges: [] });
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "c1", isGuest: false } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);
            vi.mocked(prisma.reservation.create).mockResolvedValue({ id: "res-code" } as unknown as Awaited<ReturnType<typeof prisma.reservation.create>>);
            vi.mocked(prisma.discountCode.findUnique).mockResolvedValue({
                id: "code1",
                code: "LATO2027",
                kind: "GENERAL",
                userId: null,
                discountType: "PERCENTAGE",
                value: 20,
                maxUses: 5,
                perUserLimit: 1,
                validFrom: null,
                validUntil: null,
                isActive: true,
            } as unknown as Awaited<ReturnType<typeof prisma.discountCode.findUnique>>);
        };
        const input = { date: "2026-10-28", time: "10:00", barberId: "b1", serviceIds: ["s1"], customerType: "existing" as const, existingUserId: "c1", paymentMethod: "ON_SITE" as const, isPaid: false, discountCode: "lato2027" };

        it("kod obniża cenę, użycie zapisane razem z wizytą, blokada kodu przed ponownym sprawdzeniem", async () => {
            arrange();
            vi.mocked(prisma.discountCodeRedemption.count).mockResolvedValue(0);
            const res = await createManualAppointment(input);
            expect(res.error).toBeUndefined();
            const data = (vi.mocked(prisma.reservation.create).mock.calls[0][0] as { data: Record<string, unknown> }).data;
            expect(data.totalPrice).toBe(80);
            expect(data.discountRedemption).toEqual({ create: { codeId: "code1", userId: "c1", amount: 20 } });
            expect(data.internalNotes).toBe("Kod rabatowy LATO2027: −20.00 zł");
        });

        it("limit na klienta wyczerpany – bez zapisu wizyty, kod błędu dla formularza", async () => {
            arrange();
            vi.mocked(prisma.discountCodeRedemption.count).mockResolvedValueOnce(1).mockResolvedValueOnce(1);
            const res = await createManualAppointment(input);
            expect("code" in res && res.code).toBe("DISCOUNT_CODE");
            expect(res.error).toBe("Kod rabatowy: Ten kod został już przez tego klienta wykorzystany.");
            expect(prisma.reservation.create).not.toHaveBeenCalled();
        });
    });
});
