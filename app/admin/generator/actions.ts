"use server";

import { prisma } from "@/lib/prisma";
import { assertAdmin } from "@/lib/auth/permissions";
import { assertDevEnvironment } from "@/lib/env/dev-guard";
import { singlePaymentLinesCreateInput } from "@/lib/finance/ledger";
import { revalidatePath } from "next/cache";
import { warsawDayKeyFromToday } from "@/lib/time-utils";
import type { ReservationStatus, PaymentMethod, PaymentStatus } from "@prisma/client";

export interface GeneratorInitialData {
    barbers: {
        id: string;
        name: string;
        role: string | null;
        imageUrl: string | null;
    }[];
    services: {
        id: string;
        name: string;
        price: number;
        duration: number;
        bufferTime: number;
        category: string;
    }[];
    users: {
        id: string;
        fullName: string | null;
        email: string | null;
        noShowCount: number;
        isBlocked: boolean;
        role: string;
    }[];
    stats: {
        totalReservations: number;
        testReservations: number;
        confirmedReservations: number;
        noShowReservations: number;
        cancelledReservations: number;
        totalTransactions: number;
    };
    recentReservations: {
        id: string;
        startTime: string;
        endTime: string;
        status: ReservationStatus;
        paymentMethod: PaymentMethod;
        paymentStatus: PaymentStatus;
        totalPrice: number;
        internalNotes: string | null;
        isTest: boolean;
        barber: {
            id: string;
            name: string;
        };
        user: {
            id: string;
            fullName: string | null;
            email: string | null;
        };
        services: {
            id: string;
            name: string;
            price: number;
        }[];
    }[];
}

export interface CustomGenerateParams {
    count: number;
    startDate: string;
    endDate: string;
    barberId?: string;
    userId?: string;
    serviceId?: string;
    statusMode: "REALISTIC" | "CONFIRMED" | "CANCELLED" | "NO_SHOW" | "MIXED";
    paymentMethod: "AUTO" | "ONLINE" | "ON_SITE";
    avoidConflicts?: boolean;
    respectWorkingHours?: boolean;
    avoidLunchBreak?: boolean;
    createTransactions?: boolean;
    tagAsTestData?: boolean;
}

export interface GeneratorActionResult {
    success: boolean;
    message?: string;
    error?: string;
    generatedCount?: number;
    requestedCount?: number;
    deletedCount?: number;
}

/**
 * Pobiera komplet danych startowych dla panelu generatora danych testowych.
 */
export async function getGeneratorData(): Promise<GeneratorInitialData> {
    assertDevEnvironment();
    await assertAdmin();

    const [barbers, services, users, totalReservations, testReservations, confirmedReservations, noShowReservations, cancelledReservations, totalTransactions, rawRecent] = await Promise.all([
        prisma.barber.findMany({
            where: { isActive: true },
            select: { id: true, name: true, role: true, imageUrl: true },
            orderBy: { name: "asc" },
        }),
        prisma.service.findMany({
            where: { isActive: true },
            select: { id: true, name: true, price: true, duration: true, bufferTime: true, category: true },
            orderBy: { category: "asc" },
        }),
        prisma.user.findMany({
            select: { id: true, fullName: true, email: true, noShowCount: true, isBlocked: true, role: true },
            orderBy: { email: "asc" },
        }),
        prisma.reservation.count(),
        prisma.reservation.count({
            where: { internalNotes: { contains: "[TEST_DATA]" } },
        }),
        prisma.reservation.count({
            where: { status: "CONFIRMED" },
        }),
        prisma.reservation.count({
            where: { status: "NO_SHOW" },
        }),
        prisma.reservation.count({
            where: { status: "CANCELLED" },
        }),
        prisma.transaction.count(),
        prisma.reservation.findMany({
            take: 100,
            orderBy: { startTime: "desc" },
            include: {
                barber: { select: { id: true, name: true } },
                user: { select: { id: true, fullName: true, email: true } },
                services: {
                    include: { service: { select: { name: true } } },
                },
            },
        }),
    ]);

    const recentReservations = rawRecent.map((r) => ({
        id: r.id,
        startTime: r.startTime.toISOString(),
        endTime: r.endTime.toISOString(),
        status: r.status,
        paymentMethod: r.paymentMethod,
        paymentStatus: r.paymentStatus,
        totalPrice: Number(r.totalPrice),
        internalNotes: r.internalNotes,
        isTest: (r.internalNotes || "").includes("[TEST_DATA]"),
        barber: {
            id: r.barber.id,
            name: r.barber.name,
        },
        user: {
            id: r.user.id,
            fullName: r.user.fullName,
            email: r.user.email,
        },
        services: r.services.map((s) => ({
            id: s.id,
            name: s.service.name,
            price: Number(s.priceAtBooking),
        })),
    }));

    return {
        barbers,
        services: services.map((s) => ({
            ...s,
            price: Number(s.price),
        })),
        users,
        stats: {
            totalReservations,
            testReservations,
            confirmedReservations,
            noShowReservations,
            cancelledReservations,
            totalTransactions,
        },
        recentReservations,
    };
}

/**
 * Losuje losową liczbę całkowitą z przedziału [min, max]
 */
function getRandomInt(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Losuje element z tablicy
 */
function getRandomElement<T>(array: T[]): T {
    return array[Math.floor(Math.random() * array.length)];
}

/**
 * Sprawdza czy dany przedział godzinowy koliduje z przerwą obiadową (12:00 - 13:00)
 */
function collidesWithLunch(startHour: number, startMinute: number, durationMinutes: number): boolean {
    const startMins = startHour * 60 + startMinute;
    const endMins = startMins + durationMinutes;
    const lunchStart = 12 * 60;
    const lunchEnd = 13 * 60;
    return startMins < lunchEnd && endMins > lunchStart;
}

/**
 * Generuje wizyty testowe na podstawie własnych parametrów.
 */
export async function generateAppointmentsAction(params: CustomGenerateParams): Promise<GeneratorActionResult> {
    assertDevEnvironment();
    await assertAdmin();

    try {
        const [barbers, services, users] = await Promise.all([
            prisma.barber.findMany({ where: { isActive: true } }),
            prisma.service.findMany({ where: { isActive: true } }),
            prisma.user.findMany(),
        ]);

        if (barbers.length === 0 || services.length === 0 || users.length === 0) {
            return { success: false, error: "Brak wystarczającej liczby barberów, usług lub klientów w bazie." };
        }

        const startDate = new Date(params.startDate + "T00:00:00");
        const endDate = new Date(params.endDate + "T23:59:59");
        const count = Math.min(Math.max(params.count || 10, 1), 100);

        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || startDate > endDate) {
            return { success: false, error: "Nieprawidłowy zakres dat." };
        }

        const refNow = new Date();
        const generatedReservations: string[] = [];

        const existingBookings = await prisma.reservation.findMany({
            where: {
                startTime: { gte: startDate },
                endTime: { lte: endDate },
                status: { not: "CANCELLED" },
            },
            select: { barberId: true, startTime: true, endTime: true },
        });

        const activeIntervals = existingBookings.map((b) => ({
            barberId: b.barberId,
            start: b.startTime.getTime(),
            end: b.endTime.getTime(),
        }));

        let attempts = 0;
        const maxAttempts = count * 40;

        const validTimeSlots: { hour: number; minute: number }[] = [];
        for (let h = 8; h <= 15; h++) {
            const startMin = h === 8 ? 30 : 0;
            const endMin = h === 15 ? 30 : 45;
            for (let m = startMin; m <= endMin; m += 15) {
                validTimeSlots.push({ hour: h, minute: m });
            }
        }

        while (generatedReservations.length < count && attempts < maxAttempts) {
            attempts++;

            const dayOffsetMs = getRandomInt(0, Math.floor((endDate.getTime() - startDate.getTime()) / (24 * 3600 * 1000))) * 24 * 3600 * 1000;
            const targetDate = new Date(startDate.getTime() + dayOffsetMs);

            if (targetDate.getDay() === 0) continue;

            const slot = getRandomElement(validTimeSlots);

            let barber = barbers[0];
            if (params.barberId && params.barberId !== "ALL") {
                const found = barbers.find((b) => b.id === params.barberId);
                if (found) barber = found;
            } else {
                barber = getRandomElement(barbers);
            }

            let selectedService = services[0];
            if (params.serviceId && params.serviceId !== "RANDOM") {
                const found = services.find((s) => s.id === params.serviceId);
                if (found) selectedService = found;
            } else {
                selectedService = getRandomElement(services);
            }

            const duration = selectedService.duration;
            const buffer = selectedService.bufferTime ?? 15;
            const totalDuration = duration + buffer;

            if (params.avoidLunchBreak !== false && collidesWithLunch(slot.hour, slot.minute, totalDuration)) {
                continue;
            }

            const appointmentStart = new Date(Date.UTC(
                targetDate.getFullYear(),
                targetDate.getMonth(),
                targetDate.getDate(),
                slot.hour,
                slot.minute,
                0,
                0
            ));
            const appointmentEnd = new Date(appointmentStart.getTime() + totalDuration * 60 * 1000);

            if (params.avoidConflicts !== false) {
                const collides = activeIntervals.some(
                    (interval) =>
                        interval.barberId === barber.id &&
                        appointmentStart.getTime() < interval.end &&
                        appointmentEnd.getTime() > interval.start
                );
                if (collides) continue;
            }

            let clientUser = users[0];
            if (params.userId && params.userId !== "RANDOM") {
                const found = users.find((u) => u.id === params.userId);
                if (found) clientUser = found;
            } else {
                clientUser = getRandomElement(users);
            }

            let status: ReservationStatus = "CONFIRMED";
            const isPast = appointmentStart < refNow;

            if (params.statusMode === "CONFIRMED") {
                status = "CONFIRMED";
            } else if (params.statusMode === "NO_SHOW") {
                status = "NO_SHOW";
            } else if (params.statusMode === "CANCELLED") {
                status = "CANCELLED";
            } else if (params.statusMode === "MIXED") {
                const rand = Math.random();
                if (rand < 0.6) status = "CONFIRMED";
                else if (rand < 0.8) status = "CANCELLED";
                else status = "NO_SHOW";
            } else {
                if (isPast) {
                    const rand = Math.random();
                    if (rand < 0.82) status = "CONFIRMED";
                    else if (rand < 0.92) status = "CANCELLED";
                    else status = "NO_SHOW";
                } else {
                    const rand = Math.random();
                    if (rand < 0.9) status = "CONFIRMED";
                    else status = "CANCELLED";
                }
            }

            let paymentMethod: PaymentMethod = "ON_SITE";
            if (params.paymentMethod === "ONLINE") paymentMethod = "ONLINE";
            else if (params.paymentMethod === "ON_SITE") paymentMethod = "ON_SITE";
            else paymentMethod = Math.random() > 0.4 ? "ONLINE" : "ON_SITE";

            let paymentStatus: PaymentStatus = "PENDING";
            if (status === "CONFIRMED") {
                if (isPast) {
                    paymentStatus = "PAID";
                } else {
                    paymentStatus = paymentMethod === "ONLINE" ? "PAID" : "PENDING";
                }
            } else if (status === "NO_SHOW") {
                paymentStatus = "PENDING";
            } else {
                paymentStatus = "PENDING";
            }

            const notesTag = params.tagAsTestData !== false ? "[TEST_DATA] Wygenerowano automatycznie w panelu testowym" : null;

            const created = await prisma.reservation.create({
                data: {
                    startTime: appointmentStart,
                    endTime: appointmentEnd,
                    totalPrice: selectedService.price,
                    status,
                    paymentMethod,
                    paymentStatus,
                    internalNotes: notesTag,
                    userId: clientUser.id,
                    barberId: barber.id,
                    services: {
                        create: [
                            {
                                serviceId: selectedService.id,
                                priceAtBooking: selectedService.price,
                                duration: selectedService.duration,
                                bufferTime: buffer,
                            },
                        ],
                    },
                },
            });

            if (params.createTransactions !== false && isPast && status === "CONFIRMED" && paymentStatus === "PAID") {
                const trxNumber = `TRX-${appointmentStart.toISOString().slice(0, 10).replace(/-/g, "")}-${created.id.slice(-5).toUpperCase()}`;
                const genPaymentType = paymentMethod === "ONLINE" ? "CARD" : Math.random() > 0.5 ? "CARD" : "CASH";
                await prisma.transaction.create({
                    data: {
                        number: trxNumber,
                        userId: clientUser.id,
                        totalAmount: selectedService.price,
                        discountAmount: 0,
                        paymentMethod,
                        paymentType: genPaymentType,
                        payments: { create: singlePaymentLinesCreateInput(genPaymentType, selectedService.price) },
                        type: "APPOINTMENT",
                        reservationId: created.id,
                        notes: "[TEST_DATA] Płatność za wizytę",
                        createdAt: appointmentStart,
                    },
                }).catch(() => null);
            }

            if (status === "NO_SHOW") {
                await prisma.user.update({
                    where: { id: clientUser.id },
                    data: {
                        noShowCount: { increment: 1 },
                    },
                });
            }

            activeIntervals.push({
                barberId: barber.id,
                start: appointmentStart.getTime(),
                end: appointmentEnd.getTime(),
            });

            generatedReservations.push(created.id);
        }

        revalidatePath("/admin");
        revalidatePath("/admin/calendar");
        revalidatePath("/admin/users");
        revalidatePath("/admin/transactions");
        revalidatePath("/admin/generator");
        revalidatePath("/reservations");

        return {
            success: true,
            generatedCount: generatedReservations.length,
            requestedCount: count,
            message: `Pomyślnie wygenerowano ${generatedReservations.length} wizyt testowych w wybranym okresie.`,
        };
    } catch (error) {
        console.error("Błąd podczas generowania rezerwacji:", error);
        return { success: false, error: "Wystąpił błąd podczas generowania danych w bazie." };
    }
}

/**
 * Uruchamia gotowy szybki scenariusz 1-kliknięciem.
 */
export async function runQuickPresetAction(
    presetId: "FULL_MONTH_AND_FUTURE" | "TODAY_FULL_DAY" | "SIMULATE_NO_SHOW_STRIKE",
    options?: { targetUserId?: string }
): Promise<GeneratorActionResult> {
    assertDevEnvironment();
    await assertAdmin();

    try {
        if (presetId === "FULL_MONTH_AND_FUTURE") {
            return await generateAppointmentsAction({
                count: 50,
                startDate: warsawDayKeyFromToday(-30),
                endDate: warsawDayKeyFromToday(14),
                barberId: "ALL",
                userId: "RANDOM",
                serviceId: "RANDOM",
                statusMode: "REALISTIC",
                paymentMethod: "AUTO",
                avoidConflicts: true,
                respectWorkingHours: true,
                avoidLunchBreak: true,
                createTransactions: true,
                tagAsTestData: true,
            });
        }

        if (presetId === "TODAY_FULL_DAY") {
            return await generateAppointmentsAction({
                count: 8,
                startDate: warsawDayKeyFromToday(),
                endDate: warsawDayKeyFromToday(),
                barberId: "ALL",
                userId: "RANDOM",
                serviceId: "RANDOM",
                statusMode: "CONFIRMED",
                paymentMethod: "AUTO",
                avoidConflicts: true,
                respectWorkingHours: true,
                avoidLunchBreak: true,
                createTransactions: false,
                tagAsTestData: true,
            });
        }

        if (presetId === "SIMULATE_NO_SHOW_STRIKE") {
            const users = await prisma.user.findMany({ select: { id: true, email: true, fullName: true } });
            const barbers = await prisma.barber.findMany({ where: { isActive: true }, select: { id: true } });
            const services = await prisma.service.findMany({ where: { isActive: true }, select: { id: true, price: true, duration: true } });

            if (users.length === 0 || barbers.length === 0 || services.length === 0) {
                return { success: false, error: "Brak danych w bazie." };
            }

            const targetUser = options?.targetUserId
                ? users.find((u) => u.id === options.targetUserId) || users[0]
                : users.find((u) => u.email?.includes("klient")) || users[0];

            const barber = barbers[0];
            const service = services[0];

            const dates = [
                new Date(`${warsawDayKeyFromToday(-21)}T09:00:00.000Z`),
                new Date(`${warsawDayKeyFromToday(-14)}T12:30:00.000Z`),
                new Date(`${warsawDayKeyFromToday(-7)}T10:00:00.000Z`),
            ];

            for (const d of dates) {
                await prisma.reservation.create({
                    data: {
                        startTime: d,
                        endTime: new Date(d.getTime() + (service.duration + 15) * 60000),
                        totalPrice: service.price,
                        status: "NO_SHOW",
                        paymentMethod: "ON_SITE",
                        paymentStatus: "PENDING",
                        internalNotes: `[TEST_DATA] Niestawiennictwo klienta (Symulacja No-Show)`,
                        userId: targetUser.id,
                        barberId: barber.id,
                        services: {
                            create: [
                                {
                                    serviceId: service.id,
                                    priceAtBooking: service.price,
                                    duration: service.duration,
                                    bufferTime: 15,
                                },
                            ],
                        },
                    },
                });
            }

            await prisma.user.update({
                where: { id: targetUser.id },
                data: {
                    noShowCount: 3,
                    isBlocked: true,
                },
            });

            await prisma.notification.create({
                data: {
                    userId: targetUser.id,
                    title: "Konto zablokowane - 3 niestawiennictwa",
                    message: "Twoje konto zostało automatycznie zablokowane z powodu przekroczenia limitu 3 niestawiennictw (No-Show). Skontaktuj się z recepcją salonu w celu wyjaśnienia.",
                    type: "CANCELLATION",
                },
            });

            revalidatePath("/admin");
            revalidatePath("/admin/users");
            revalidatePath("/admin/calendar");
            revalidatePath("/admin/generator");

            return {
                success: true,
                message: `Dodano 3 wizyty NO_SHOW dla klienta ${targetUser.fullName || targetUser.email}. Konto otrzymało 3 ostrzeżenia i zostało zablokowane (możesz odblokować w /admin/users).`,
            };
        }

        return { success: false, error: "Nieznany preset." };
    } catch (error) {
        console.error("Błąd podczas uruchamiania presetu:", error);
        return { success: false, error: "Wystąpił błąd podczas generowania presetu." };
    }
}

/**
 * Bezpiecznie usuwa wszystkie dane oznaczone tagiem [TEST_DATA].
 */
export async function deleteTestDataAction(): Promise<GeneratorActionResult> {
    assertDevEnvironment();
    await assertAdmin();

    try {
        const testReservations = await prisma.reservation.findMany({
            where: { internalNotes: { contains: "[TEST_DATA]" } },
            select: { id: true, userId: true, status: true },
        });

        const testIds = testReservations.map((r) => r.id);

        if (testIds.length === 0) {
            await prisma.transaction.deleteMany({
                where: { refundOf: { notes: { contains: "[TEST_DATA]" } } },
            });
            const deletedTrx = await prisma.transaction.deleteMany({
                where: { notes: { contains: "[TEST_DATA]" } },
            });
            return {
                success: true,
                deletedCount: 0,
                message: `Nie znaleziono wizyt testowych do usunięcia (usunięto ${deletedTrx.count} transakcji testowych).`,
            };
        }

        await prisma.transaction.deleteMany({
            where: {
                refundOf: {
                    OR: [
                        { reservationId: { in: testIds } },
                        { notes: { contains: "[TEST_DATA]" } },
                    ],
                },
            },
        });
        await prisma.transaction.deleteMany({
            where: {
                OR: [
                    { reservationId: { in: testIds } },
                    { notes: { contains: "[TEST_DATA]" } },
                ],
            },
        });

        await prisma.reservationService.deleteMany({
            where: { reservationId: { in: testIds } },
        });

        const deleteRes = await prisma.reservation.deleteMany({
            where: { id: { in: testIds } },
        });

        const affectedUserIds = Array.from(new Set(testReservations.map((r) => r.userId)));
        for (const uId of affectedUserIds) {
            const realNoShows = await prisma.reservation.count({
                where: { userId: uId, status: "NO_SHOW" },
            });
            await prisma.user.update({
                where: { id: uId },
                data: {
                    noShowCount: realNoShows,
                    ...(realNoShows < 3 ? { isBlocked: false } : {}),
                },
            });
        }

        revalidatePath("/admin");
        revalidatePath("/admin/calendar");
        revalidatePath("/admin/users");
        revalidatePath("/admin/transactions");
        revalidatePath("/admin/generator");
        revalidatePath("/reservations");

        return {
            success: true,
            deletedCount: deleteRes.count,
            message: `Pomyślnie usunięto ${deleteRes.count} wizyt testowych i powiązane transakcje. Zaktualizowano liczniki No-Show.`,
        };
    } catch (error) {
        console.error("Błąd podczas usuwania danych testowych:", error);
        return { success: false, error: "Wystąpił błąd podczas czyszczenia bazy danych." };
    }
}

/**
 * Usuwa pojedynczą rezerwację z poziomu tabeli generatora.
 */
export async function deleteSingleReservationAction(reservationId: string): Promise<GeneratorActionResult> {
    assertDevEnvironment();
    await assertAdmin();

    try {
        const res = await prisma.reservation.findUnique({
            where: { id: reservationId },
            select: { id: true, userId: true, status: true },
        });

        if (!res) {
            return { success: false, error: "Rezerwacja nie istnieje." };
        }

        await prisma.transaction.deleteMany({
            where: { refundOf: { reservationId } },
        });
        await prisma.transaction.deleteMany({
            where: { reservationId },
        });

        await prisma.reservationService.deleteMany({
            where: { reservationId },
        });

        await prisma.reservation.delete({
            where: { id: reservationId },
        });

        if (res.status === "NO_SHOW") {
            const count = await prisma.reservation.count({
                where: { userId: res.userId, status: "NO_SHOW" },
            });
            await prisma.user.update({
                where: { id: res.userId },
                data: {
                    noShowCount: count,
                    ...(count < 3 ? { isBlocked: false } : {}),
                },
            });
        }

        revalidatePath("/admin");
        revalidatePath("/admin/calendar");
        revalidatePath("/admin/users");
        revalidatePath("/admin/transactions");
        revalidatePath("/admin/generator");

        return { success: true, message: "Wizyta została usunięta." };
    } catch (error) {
        console.error("Błąd podczas usuwania wizyty:", error);
        return { success: false, error: "Nie udało się usunąć wizyty." };
    }
}

/**
 * Resetuje kary i blokadę użytkownika (ustawia noShowCount = 0 i isBlocked = false).
 */
export async function resetUserStrikesAction(userId: string): Promise<GeneratorActionResult> {
    assertDevEnvironment();
    await assertAdmin();

    try {
        await prisma.user.update({
            where: { id: userId },
            data: {
                noShowCount: 0,
                isBlocked: false,
            },
        });

        revalidatePath("/admin/users");
        revalidatePath("/admin/generator");

        return { success: true, message: "Pomyślnie zresetowano ostrzeżenia i odblokowano klienta." };
    } catch (error) {
        console.error("Błąd resetowania ostrzeżeń:", error);
        return { success: false, error: "Wystąpił błąd podczas resetowania ostrzeżeń." };
    }
}
