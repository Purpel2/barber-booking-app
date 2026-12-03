import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    getAppointmentCheckoutDetails,
    finalizeAppointmentCheckoutAction,
} from "@/app/admin/calendar/checkout-actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import * as auditLoggerModule from "@/lib/admin/audit-logger";
import { createManualAppointment } from "@/app/admin/calendar/actions";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        promotion: { findMany: vi.fn().mockResolvedValue([]) },
        salonSettings: { findUnique: vi.fn().mockResolvedValue(null) },
        userSubscription: { findFirst: vi.fn().mockResolvedValue(null) },
        reservation: {
            findUnique: vi.fn(),
            update: vi.fn(),
        },
        product: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
        },
        transaction: {
            count: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
        },
        transactionPayment: {
            deleteMany: vi.fn(),
        },
        saleItem: {
            deleteMany: vi.fn(),
            create: vi.fn(),
        },
        stockMovement: {
            create: vi.fn(),
        },
        cashShiftClose: {
            findFirst: vi.fn(),
        },
        auditLog: {
            create: vi.fn(),
        },
        $transaction: vi.fn(),
    },
}));

vi.mock("@/app/admin/calendar/actions", () => ({
    createManualAppointment: vi.fn(),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Rachunek wizyty: usługi, rabat ręczny, napiwki i transakcja", () => {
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

        vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => {
            const mockTx = {
                $executeRaw: vi.fn().mockResolvedValue(1),
                reservation: prisma.reservation,
                product: prisma.product,
                transaction: prisma.transaction,
                transactionPayment: prisma.transactionPayment,
                saleItem: prisma.saleItem,
                stockMovement: prisma.stockMovement,
                cashShiftClose: prisma.cashShiftClose,
                auditLog: prisma.auditLog,
                salonSettings: prisma.salonSettings,
                userSubscription: prisma.userSubscription,
            };
            return (callback as (tx: unknown) => Promise<unknown>)(mockTx);
        });
    });

    describe("1. getAppointmentCheckoutDetails", () => {
        it("zwraca szczegóły wizyty, usługi i status VIP — bez listy kosmetyków", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-101",
                startTime: new Date("2026-10-28T10:00:00.000Z"),
                endTime: new Date("2026-10-28T10:45:00.000Z"),
                totalPrice: 120,
                paymentMethod: "ON_SITE",
                paymentStatus: "PENDING",
                status: "CONFIRMED",
                internalNotes: "Klient preferuje cieniowanie skin fade",
                barber: { id: "barber-1", name: "Piotr Nowak", role: "Master Barber" },
                chair: { id: "chair-1", name: "Fotel 1", number: 1 },
                user: {
                    id: "user-1",
                    fullName: "Jan Kowalski",
                    email: "jan@example.com",
                    phonePrefix: "+48",
                    phoneBody: "501234567",
                    avatarUrl: null,
                    subscriptions: [
                        {
                            status: "ACTIVE",
                            plan: { id: "plan-prime", name: "VIP Prime Club" },
                        },
                    ],
                },
                services: [
                    {
                        id: "rs-1",
                        priceAtBooking: 120,
                        duration: 45,
                        service: { name: "Strzyżenie Brody i Włosów" },
                    },
                ],
                transaction: null,
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await getAppointmentCheckoutDetails("res-101");

            expect(res.error).toBeUndefined();
            expect(res.data).toBeDefined();
            expect(res.data?.reservation.id).toBe("res-101");
            expect(res.data?.reservation.user.isVip).toBe(true);
            expect(res.data?.reservation.services).toHaveLength(1);
            expect(res.data?.reservation.services[0].price).toBe(120);
            expect(res.data).not.toHaveProperty("products");
            expect(res.data?.servicesPrepaidOnline).toBe(false);
            expect(res.data?.hasLegacyProductLines).toBe(false);
        });

        it("zwraca błąd jeśli rezerwacja nie istnieje w bazie", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(null);

            const res = await getAppointmentCheckoutDetails("non-existent");
            expect(res.error).toBe("Nie znaleziono rezerwacji w systemie.");
        });
    });

    describe("2. finalizeAppointmentCheckoutAction - walidacja i kalkulacje", () => {
        beforeEach(() => {
            vi.mocked(prisma.cashShiftClose.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.transaction.count).mockResolvedValue(15);
        });

        it("odrzuca rozliczenie anulowanej wizyty", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-cancel",
                status: "CANCELLED",
                services: [],
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-cancel",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 0,
                paymentType: "CASH",
            });

            expect(res.error).toBe("Nie można rozliczyć anulowanej wizyty lub wizyty No-Show.");
        });

        it("nie zmienia rachunku z historyczną sprzedażą kosmetyków (korekta tylko zwrotem)", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-legacy",
                userId: "user-1",
                barberId: "barber-1",
                status: "COMPLETED",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 80, service: { name: "Strzyżenie Męskie" } }],
                user: { id: "user-1", fullName: "Jan Kowalski" },
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: {
                    id: "legacy-tx",
                    number: "TRX-LEGACY",
                    paymentMethod: "ON_SITE",
                    createdAt: new Date("2026-10-28T09:00:00.000Z"),
                    items: [{ id: "i-1", productId: "prod-old", quantity: 1 }],
                    refunds: [],
                },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-legacy",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 0,
                paymentType: "CARD",
            });

            expect(res.error).toContain("sprzedaż kosmetyków sprzed wyłączenia magazynu");
            expect(prisma.saleItem.deleteMany).not.toHaveBeenCalled();
            expect(prisma.transaction.update).not.toHaveBeenCalled();
        });

        it("pomyślnie rozlicza wizytę: usługi, rabat kwotowy i napiwek dla fryzjera", async () => {
            const auditSpy = vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();

            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-checkout-1",
                userId: "user-1",
                barberId: "barber-1",
                status: "CONFIRMED",
                paymentStatus: "PENDING",
                services: [
                    { id: "rs-1", serviceId: "svc-1", priceAtBooking: 100, service: { name: "Combo Broda + Włosy" } },
                ],
                user: { id: "user-1", fullName: "Jan Kowalski" },
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: null,
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-checkout-1",
                discountType: "FIXED",
                discountValue: 20,
                tipAmount: 15,
                paymentType: "BLIK",
                notes: "Płatność BLIK przy fotelu",
            });

            expect(res.error).toBeUndefined();
            expect(res.success).toBe(true);
            expect(res.totalAmount).toBe(95);

            expect(prisma.product.updateMany).not.toHaveBeenCalled();
            expect(prisma.stockMovement.create).not.toHaveBeenCalled();

            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        userId: "user-1",
                        totalAmount: 95,
                        discountAmount: 20,
                        tipAmount: 15,
                        paymentMethod: "ON_SITE",
                        paymentType: "BLIK",
                        type: "APPOINTMENT",
                        reservationId: "res-checkout-1",
                        items: {
                            create: [expect.objectContaining({ serviceName: "Combo Broda + Włosy", unitPrice: 100 })],
                        },
                        payments: { create: [{ method: "BLIK", amount: 95 }] },
                    }),
                })
            );

            expect(prisma.reservation.update).toHaveBeenCalledWith({
                where: { id: "res-checkout-1" },
                data: {
                    status: "COMPLETED",
                    paymentStatus: "PAID",
                    paymentMethod: "ON_SITE",
                },
            });

            expect(auditSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "APPOINTMENT_CHECKOUT_COMPLETED",
                    entityId: "res-checkout-1",
                    newValues: expect.objectContaining({
                        totalAmount: 95,
                        discountAmount: 20,
                        tipAmount: 15,
                        payments: [{ method: "BLIK", amount: 95 }],
                    }),
                })
            );

            expect(createManualAppointment).not.toHaveBeenCalled();
        });

        it("prawidłowo oblicza rabat procentowy (%) z zaokrągleniem", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-percent",
                userId: "user-vip",
                barberId: "barber-1",
                status: "CONFIRMED",
                services: [
                    { id: "rs-1", serviceId: "svc-1", priceAtBooking: 150, service: { name: "VIP Full Package" } },
                ],
                user: { id: "user-vip", fullName: "VIP Klient" },
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: null,
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-percent",
                discountType: "PERCENTAGE",
                discountValue: 15,
                tipAmount: 0,
                paymentType: "CARD",
            });

            expect(res.success).toBe(true);
            expect(res.totalAmount).toBe(127.5);
            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        totalAmount: 127.5,
                        discountAmount: 22.5,
                        tipAmount: 0,
                    }),
                })
            );
        });

        it("przyjmuje płatność dzieloną (gotówka + karta) i zapisuje dwie linie płatności", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-split",
                userId: "user-1",
                barberId: "barber-1",
                status: "IN_PROGRESS",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 120, service: { name: "Strzyżenie + Broda" } }],
                user: { id: "user-1" },
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: null,
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-split",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 0,
                payments: [
                    { method: "CASH", amount: 50 },
                    { method: "CARD", amount: 70 },
                ],
            });

            expect(res.success).toBe(true);
            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        totalAmount: 120,
                        paymentType: null,
                        payments: {
                            create: [
                                { method: "CASH", amount: 50 },
                                { method: "CARD", amount: 70 },
                            ],
                        },
                    }),
                })
            );
        });

        it("odrzuca płatność dzieloną, która nie domyka kwoty do zapłaty", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-split-bad",
                userId: "user-1",
                barberId: "barber-1",
                status: "CONFIRMED",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 120, service: { name: "Strzyżenie" } }],
                user: { id: "user-1" },
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: null,
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-split-bad",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 0,
                payments: [
                    { method: "CASH", amount: 50 },
                    { method: "CARD", amount: 50 },
                ],
            });

            expect(res.error).toContain("musi być równa kwocie do zapłaty");
            expect(prisma.transaction.create).not.toHaveBeenCalled();
            expect(prisma.reservation.update).not.toHaveBeenCalled();
        });

        it("aktualizuje transakcję z otwartej zmiany: podmienia pozycje i linie płatności", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-existing-tx",
                userId: "user-1",
                barberId: "barber-1",
                status: "CONFIRMED",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 70, service: { name: "Strzyżenie brody" } }],
                user: { id: "user-1", fullName: "Marek Testowy" },
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: {
                    id: "existing-tx-id",
                    number: "TRX-20261028-0005-9999",
                    paymentMethod: "ON_SITE",
                    createdAt: new Date("2026-10-28T09:00:00.000Z"),
                    items: [{ id: "item-old-1", productId: null, serviceName: "Strzyżenie brody", quantity: 1 }],
                    refunds: [],
                },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-existing-tx",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 10,
                paymentType: "CASH",
            });

            expect(res.success).toBe(true);
            expect(res.totalAmount).toBe(80);
            expect(res.transactionNumber).toBe("TRX-20261028-0005-9999");

            expect(prisma.product.update).not.toHaveBeenCalled();
            expect(prisma.saleItem.deleteMany).toHaveBeenCalledWith({ where: { transactionId: "existing-tx-id" } });
            expect(prisma.transactionPayment.deleteMany).toHaveBeenCalledWith({ where: { transactionId: "existing-tx-id" } });
            expect(prisma.transaction.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "existing-tx-id" },
                    data: expect.objectContaining({
                        totalAmount: 80,
                        tipAmount: 10,
                        paymentType: "CASH",
                        payments: { create: [{ method: "CASH", amount: 80 }] },
                    }),
                })
            );
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("nie modyfikuje transakcji z zamkniętej zmiany kasowej", async () => {
            vi.mocked(prisma.cashShiftClose.findFirst).mockResolvedValue({
                closedAt: new Date("2026-10-28T18:00:00.000Z"),
            } as unknown as Awaited<ReturnType<typeof prisma.cashShiftClose.findFirst>>);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-closed",
                userId: "user-1",
                barberId: "barber-1",
                status: "COMPLETED",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 70, service: { name: "Strzyżenie" } }],
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: {
                    id: "closed-tx",
                    number: "TRX-CLOSED",
                    paymentMethod: "ON_SITE",
                    createdAt: new Date("2026-10-28T10:00:00.000Z"),
                    items: [],
                    refunds: [],
                },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-closed",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 0,
                paymentType: "CASH",
            });

            expect(res.error).toContain("zamkniętej zmiany kasowej");
            expect(prisma.transaction.update).not.toHaveBeenCalled();
            expect(prisma.saleItem.deleteMany).not.toHaveBeenCalled();
        });

        it("wizyta opłacona online: transakcja Stripe nietknięta, napiwek w osobnej dopłacie", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-online",
                userId: "user-1",
                barberId: "barber-1",
                status: "CONFIRMED",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 100, service: { name: "Strzyżenie" } }],
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: {
                    id: "stripe-tx",
                    number: "TRX-STRIPE",
                    paymentMethod: "ONLINE",
                    totalAmount: 100,
                    createdAt: new Date("2026-10-27T10:00:00.000Z"),
                    items: [],
                    refunds: [],
                },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);
            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-online",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 5,
                paymentType: "CARD",
            });

            expect(res.success).toBe(true);
            expect(res.totalAmount).toBe(5);
            expect(prisma.transaction.update).not.toHaveBeenCalled();
            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        type: "TIP",
                        totalAmount: 5,
                        tipAmount: 5,
                        payments: { create: [{ method: "CARD", amount: 5 }] },
                    }),
                })
            );
            const createArg = vi.mocked(prisma.transaction.create).mock.calls[0][0] as { data: Record<string, unknown> };
            expect(createArg.data).not.toHaveProperty("reservationId");
            expect(prisma.reservation.update).toHaveBeenCalledWith({
                where: { id: "res-online" },
                data: { status: "COMPLETED", paymentStatus: "PAID" },
            });
        });

        it("wizyta opłacona online bez napiwku: zamyka wizytę bez nowej transakcji", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-online-0",
                userId: "user-1",
                barberId: "barber-1",
                status: "IN_PROGRESS",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 100, service: { name: "Strzyżenie" } }],
                barber: { id: "barber-1", name: "Piotr Nowak" },
                transaction: { id: "stripe-tx", number: "TRX-STRIPE-0", paymentMethod: "ONLINE", totalAmount: 100, createdAt: new Date(), items: [], refunds: [] },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({ reservationId: "res-online-0", discountType: "NONE", discountValue: 0, tipAmount: 0, payments: [] });

            expect(res.success).toBe(true);
            expect(res.totalAmount).toBe(0);
            expect(res.transactionNumber).toBe("TRX-STRIPE-0");
            expect(prisma.transaction.create).not.toHaveBeenCalled();
            expect(prisma.reservation.update).toHaveBeenCalledWith({ where: { id: "res-online-0" }, data: { status: "COMPLETED", paymentStatus: "PAID" } });
        });

        it("rebooking: po rozliczeniu umawia kolejną wizytę u tego samego barbera z tymi samymi usługami", async () => {
            vi.mocked(createManualAppointment).mockResolvedValue({ success: true, reservationId: "res-next" });
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-rebook",
                userId: "user-42",
                barberId: "barber-7",
                status: "IN_PROGRESS",
                services: [
                    { id: "rs-1", serviceId: "svc-cut", priceAtBooking: 80, service: { name: "Strzyżenie" } },
                    { id: "rs-2", serviceId: "svc-beard", priceAtBooking: 40, service: { name: "Broda" } },
                ],
                barber: { id: "barber-7", name: "Kuba" },
                transaction: null,
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-rebook",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 0,
                paymentType: "CARD",
                rebook: { date: "2026-11-25", time: "10:00" },
            });

            expect(res.success).toBe(true);
            expect(createManualAppointment).toHaveBeenCalledWith(
                expect.objectContaining({
                    date: "2026-11-25",
                    time: "10:00",
                    barberId: "barber-7",
                    serviceIds: ["svc-cut", "svc-beard"],
                    customerType: "existing",
                    existingUserId: "user-42",
                })
            );
            expect(res.rebook).toEqual({ success: true, reservationId: "res-next", date: "2026-11-25", time: "10:00" });
        });

        it("rebooking: błąd terminu nie cofa rozliczenia", async () => {
            vi.mocked(createManualAppointment).mockResolvedValue({ error: "Kolizja terminów!" });
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-rebook-fail",
                userId: "user-42",
                barberId: "barber-7",
                status: "IN_PROGRESS",
                services: [{ id: "rs-1", serviceId: "svc-cut", priceAtBooking: 80, service: { name: "Strzyżenie" } }],
                barber: { id: "barber-7", name: "Kuba" },
                transaction: null,
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-rebook-fail",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 0,
                paymentType: "CARD",
                rebook: { date: "2026-11-25", time: "10:00" },
            });

            expect(res.success).toBe(true);
            expect(prisma.transaction.create).toHaveBeenCalled();
            expect(res.rebook).toEqual({ success: false, error: "Kolizja terminów!" });
        });
    });

    describe("3. własność wizyty i zakres kasy przy fotelu", () => {
        const barberActor = (barberId: string | null, permissions: string[] = ["MANAGE_APPOINTMENTS"]) => ({
            id: "u-staff",
            email: "b@freshcut.pl",
            firstName: "Piotr",
            lastName: "Nowak",
            fullName: "Piotr Nowak",
            role: "STAFF",
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
            staffRole: { id: "r", name: "Barber", isProvider: Boolean(barberId), color: "#000", permissions },
            barber: barberId ? { id: barberId, name: "Piotr Nowak", role: "Barber" } : null,
        });
        const reservation = (barberId: string, transaction: unknown = null) =>
            ({
                id: "res-own",
                barberId,
                status: "IN_PROGRESS",
                services: [{ id: "rs-1", serviceId: "svc-1", priceAtBooking: 80, listPrice: 80, discountAmount: 0, promotionId: null, service: { name: "Strzyżenie" } }],
                user: { id: "user-1", fullName: "Jan Kowalski" },
                barber: { id: barberId, name: "Piotr Nowak" },
                transaction,
            }) as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>;
        const baseInput = { reservationId: "res-own", discountType: "NONE" as const, discountValue: 0, tipAmount: 10, paymentType: "CASH" as const };

        beforeEach(() => {
            vi.mocked(prisma.cashShiftClose.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.transaction.count).mockResolvedValue(3);
        });

        it("barber nie rozliczy cudzej wizyty, mimo MANAGE_APPOINTMENTS z szablonu roli", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-2"));

            const res = await finalizeAppointmentCheckoutAction(baseInput);

            expect(res.error).toBe("Możesz rozliczać tylko własne wizyty.");
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("barber nie zobaczy rachunku cudzej wizyty", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-2"));

            const res = await getAppointmentCheckoutDetails("res-own");

            expect(res.error).toBe("Możesz rozliczać tylko własne wizyty.");
            expect(res.data).toBeUndefined();
        });

        it("przy fotelu: rabat ręczny jest odrzucany (to zakres recepcji)", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-1"));

            const withDiscount = await finalizeAppointmentCheckoutAction({ ...baseInput, discountType: "PERCENTAGE", discountValue: 10 });
            expect(withDiscount.error).toBe("Rabat ręczny nalicza recepcja.");
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("przy fotelu: ponowne rozliczenie rachunku z historycznymi kosmetykami jest blokowane", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(
                reservation("barber-1", { id: "t-1", number: "TRX-1", paymentMethod: "ON_SITE", createdAt: new Date(), items: [{ productId: "p-1", quantity: 1 }], refunds: [] })
            );

            const res = await finalizeAppointmentCheckoutAction(baseInput);
            expect(res.error).toContain("sprzed wyłączenia magazynu");
        });

        it("barber rozlicza własną wizytę: usługi + napiwek", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-1"));
            vi.mocked(prisma.transaction.create).mockResolvedValue({ id: "t-new", number: "TRX-2026-0004" } as never);

            const res = await finalizeAppointmentCheckoutAction(baseInput);

            expect(res.error).toBeUndefined();
            expect(res.success).toBe(true);
            expect(res.totalAmount).toBe(90);
        });

        it("kasa przy fotelu (CheckoutPanel): napiwek 20 zł kartą → usługi + napiwek w jednej linii płatności", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-1"));
            vi.mocked(prisma.transaction.create).mockResolvedValue({ id: "t-new", number: "TRX-2026-0006" } as never);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-own",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 20,
                payments: [{ method: "CARD", amount: 100 }],
                paymentType: "CARD",
            });

            expect(res.error).toBeUndefined();
            expect(res.totalAmount).toBe(100);
            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ type: "APPOINTMENT", totalAmount: 100, tipAmount: 20, payments: { create: [{ method: "CARD", amount: 100 }] } }),
                })
            );
        });

        it("kasa przy fotelu: wizyta opłacona online — pobierany tylko napiwek", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(
                reservation("barber-1", { id: "stripe-tx", number: "TRX-STRIPE", paymentMethod: "ONLINE", totalAmount: 80, createdAt: new Date(), items: [], refunds: [] })
            );
            vi.mocked(prisma.transaction.create).mockResolvedValue({ id: "t-tip", number: "TRX-2026-0007" } as never);

            const res = await finalizeAppointmentCheckoutAction({
                reservationId: "res-own",
                discountType: "NONE",
                discountValue: 0,
                tipAmount: 10,
                payments: [{ method: "BLIK", amount: 10 }],
                paymentType: "BLIK",
            });

            expect(res.error).toBeUndefined();
            expect(res.totalAmount).toBe(10);
            expect(prisma.transaction.update).not.toHaveBeenCalled();
            expect(prisma.transaction.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ totalAmount: 10, tipAmount: 10 }) }));
        });

        it("kasa przy fotelu: płatność niedomykająca kwoty (np. stary napiwek w linii) jest odrzucana", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-1"));

            const res = await finalizeAppointmentCheckoutAction({ ...baseInput, tipAmount: 20, payments: [{ method: "CARD", amount: 90 }], paymentType: "CARD" });

            expect(res.success).not.toBe(true);
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("kasa przy fotelu: cudza wizyta odrzucona także z napiwkiem", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor("barber-1") as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-2"));

            const res = await finalizeAppointmentCheckoutAction({ ...baseInput, tipAmount: 20, payments: [{ method: "CARD", amount: 100 }], paymentType: "CARD" });

            expect(res.error).toBe("Możesz rozliczać tylko własne wizyty.");
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("recepcja (bez profilu barbera) rozlicza dowolną wizytę, także z rabatem", async () => {
            vi.spyOn(permissions, "assertPermission").mockResolvedValue(barberActor(null) as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue(reservation("barber-2"));
            vi.mocked(prisma.transaction.create).mockResolvedValue({ id: "t-new", number: "TRX-2026-0005" } as never);

            const res = await finalizeAppointmentCheckoutAction({ ...baseInput, discountType: "FIXED", discountValue: 10 });

            expect(res.error).toBeUndefined();
            expect(res.success).toBe(true);
            expect(res.totalAmount).toBe(80);
        });
    });
});
