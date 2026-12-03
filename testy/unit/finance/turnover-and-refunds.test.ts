import { describe, it, expect, vi, beforeEach } from "vitest";
import { calculateTurnover, ensureAppointmentTransaction } from "@/lib/finance/transactions";
import { refundTransaction } from "@/app/admin/transactions/actions";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import * as permissions from "@/lib/auth/permissions";
import * as auditLoggerModule from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        transaction: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            count: vi.fn(),
        },
        reservation: {
            findUnique: vi.fn(),
            update: vi.fn(),
        },
        auditLog: {
            create: vi.fn(),
        },
        notification: {
            create: vi.fn(),
        },
        $transaction: vi.fn(),
    },
}));

vi.mock("@/lib/stripe", () => ({
    stripe: {
        refunds: {
            create: vi.fn(),
        },
        checkout: {
            sessions: {
                retrieve: vi.fn(),
            },
        },
    },
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Obrót, rejestracja transakcji i zwroty", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        const mockAdmin = {
            id: "admin-user-1",
            email: "admin@freshcut.pl",
            firstName: "Admin",
            lastName: "Barbershop",
            fullName: "Admin Barbershop",
            role: "ADMIN" as const,
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
        };
        vi.spyOn(permissions, "assertAdmin").mockResolvedValue(mockAdmin);
        vi.spyOn(permissions, "assertPermission").mockResolvedValue(mockAdmin);

        vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => {
            const mockTx = {
                $executeRaw: vi.fn().mockResolvedValue(1),
                transaction: prisma.transaction,
                reservation: prisma.reservation,
                auditLog: prisma.auditLog,
            };
            return (callback as (tx: unknown) => Promise<unknown>)(mockTx);
        });
        vi.mocked(prisma.transaction.count).mockResolvedValue(41);
        vi.mocked(prisma.notification.create).mockResolvedValue({} as never);
    });

    describe("1. calculateTurnover", () => {
        it("powinien prawidłowo sumować przychody z usług, produktów i subskrypcji", () => {
            const transactions = [
                { id: "t1", totalAmount: 120, type: "APPOINTMENT" as const, reservationId: "r1" },
                { id: "t2", totalAmount: 80, type: "PRODUCT_SALE" as const },
                { id: "t3", totalAmount: 150, type: "MEMBERSHIP" as const },
            ];

            const summary = calculateTurnover(transactions, []);

            expect(summary.serviceRevenue).toBe(120);
            expect(summary.productRevenue).toBe(80);
            expect(summary.membershipRevenue).toBe(150);
            expect(summary.totalRevenue).toBe(350);
            expect(summary.refundedAmount).toBe(0);
        });

        it("odejmuje wpis REFUND (kwota ujemna) od kategorii transakcji pierwotnej, nie zmieniając oryginału", () => {
            const transactions = [
                { id: "t1", totalAmount: 120, type: "APPOINTMENT" as const, reservationId: "r1" },
                { id: "t2", totalAmount: 100, type: "APPOINTMENT" as const, reservationId: "r2" },
                { id: "t3", totalAmount: 50, type: "PRODUCT_SALE" as const },
                { id: "rf1", totalAmount: -100, type: "REFUND" as const, refundOf: { type: "APPOINTMENT" as const } },
                { id: "rf2", totalAmount: -20, type: "REFUND" as const, refundOf: { type: "PRODUCT_SALE" as const } },
            ];

            const summary = calculateTurnover(transactions, []);

            expect(summary.serviceRevenue).toBe(120);
            expect(summary.productRevenue).toBe(30);
            expect(summary.totalRevenue).toBe(150);
            expect(summary.refundedAmount).toBe(120);
        });

        it("dzień sprzedaży pozostaje niezmienny: bez wpisu REFUND w okresie oryginał liczony w całości", () => {
            const daySales = [
                { id: "t2", totalAmount: 100, type: "APPOINTMENT" as const, notes: "REFUNDED: legacy", reservationId: "r2" },
            ];

            expect(calculateTurnover(daySales, []).totalRevenue).toBe(100);
        });

        it("powinien uwzględniać rezerwacje CONFIRMED/COMPLETED bez powielania istniejących transakcji", () => {
            const transactions = [
                { id: "t1", totalAmount: 100, type: "APPOINTMENT" as const, reservationId: "r1" },
            ];

            const reservations = [
                { id: "r1", totalPrice: 100, status: "COMPLETED", paymentStatus: "PAID" },
                { id: "r2", totalPrice: 70, status: "CONFIRMED", paymentStatus: "PAID" },
                { id: "r3", totalPrice: 90, status: "CANCELLED", paymentStatus: "REFUNDED" },
            ];

            const summary = calculateTurnover(transactions, reservations);

            expect(summary.serviceRevenue).toBe(170);
            expect(summary.totalRevenue).toBe(170);
        });
    });

    describe("2. ensureAppointmentTransaction", () => {
        it("powinien zwrócić istniejącą transakcję bez ponownego zapisu", async () => {
            const existing = {
                id: "tx-exist",
                number: "TRX-20261026-0001-1234",
                reservationId: "res-1",
                totalAmount: 100,
                items: [],
            };

            vi.mocked(prisma.transaction.findUnique).mockResolvedValue(
                existing as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>
            );

            const result = await ensureAppointmentTransaction("res-1");

            expect(result).toBe(existing);
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("powinien utworzyć transakcję z pozycjami usług dla opłaconej wizyty", async () => {
            vi.mocked(prisma.transaction.findUnique).mockResolvedValue(null);
            vi.mocked(prisma.transaction.count).mockResolvedValue(5);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "res-new",
                userId: "user-1",
                totalPrice: 150,
                paymentMethod: "ON_SITE",
                services: [
                    {
                        service: { name: "Strzyżenie brody" },
                        priceAtBooking: 60,
                    },
                    {
                        service: { name: "Strzyżenie włosów" },
                        priceAtBooking: 90,
                    },
                ],
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            vi.mocked(prisma.transaction.create).mockResolvedValue({
                id: "tx-created",
                number: "TRX-20261026-0006-5555",
                totalAmount: 150,
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.create>>);

            const res = await ensureAppointmentTransaction("res-new", {
                paymentMethod: "ON_SITE",
                paymentType: "CASH",
            });

            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        reservationId: "res-new",
                        userId: "user-1",
                        paymentMethod: "ON_SITE",
                        paymentType: "CASH",
                        type: "APPOINTMENT",
                        items: {
                            create: expect.arrayContaining([
                                expect.objectContaining({ serviceName: "Strzyżenie brody", unitPrice: 60 }),
                                expect.objectContaining({ serviceName: "Strzyżenie włosów", unitPrice: 90 }),
                            ]),
                        },
                        payments: { create: [{ method: "CASH", amount: 150 }] },
                    }),
                })
            );
            expect(res.id).toBe("tx-created");
        });
    });

    describe("3. refundTransaction (księga append-only: wpis REFUND z kwotą ujemną)", () => {
        it("powinien zablokować zwrot nieistniejącej transakcji", async () => {
            vi.mocked(prisma.transaction.findUnique).mockResolvedValue(null);

            const res = await refundTransaction("missing-tx");

            expect(res).toEqual({ error: "Transakcja nie istnieje w rejestrze." });
            expect(stripe.refunds.create).not.toHaveBeenCalled();
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("powinien zablokować zwrot ponad pozostałą kwotę (transakcja już w całości zwrócona)", async () => {
            vi.mocked(prisma.transaction.findUnique).mockResolvedValue({
                id: "tx-refunded",
                type: "APPOINTMENT",
                totalAmount: 90,
                paymentMethod: "ON_SITE",
                payments: [{ method: "CASH", amount: 90 }],
                refunds: [{ totalAmount: -90 }],
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>);

            const res = await refundTransaction("tx-refunded");

            expect(res).toEqual({ error: "Ta transakcja została już w całości zwrócona." });
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("nie pozwala zwrócić wpisu korygującego REFUND", async () => {
            vi.mocked(prisma.transaction.findUnique).mockResolvedValue({
                id: "rf-1",
                type: "REFUND",
                totalAmount: -50,
                payments: [],
                refunds: [],
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>);

            const res = await refundTransaction("rf-1");
            expect(res.error).toContain("wpisu korygującego");
        });

        it("zwrot online: Stripe z kwotą i kluczem idempotencji, nowy wpis REFUND, oryginał nietknięty", async () => {
            process.env.STRIPE_SECRET_KEY = "sk_test_mocked";
            const auditSpy = vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();

            vi.mocked(prisma.transaction.findUnique).mockResolvedValue({
                id: "tx-online",
                number: "TRX-20261026-0042",
                type: "APPOINTMENT",
                totalAmount: 120,
                paymentMethod: "ONLINE",
                paymentType: "CARD",
                notes: "Stripe Session: cs_test_123 | PI: pi_3Pxyz0001",
                userId: "user-client-1",
                payments: [{ method: "CARD", amount: 120 }],
                refunds: [],
                reservation: { id: "res-online", status: "CONFIRMED", paymentStatus: "PAID" },
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>);
            vi.mocked(prisma.transaction.create).mockResolvedValue({ id: "rf-new" } as never);
            vi.mocked(stripe.refunds.create).mockResolvedValue({
                id: "re_real_stripe_999",
            } as unknown as Awaited<ReturnType<typeof stripe.refunds.create>>);

            const res = await refundTransaction("tx-online", "Klient musiał wyjechać");

            expect(stripe.refunds.create).toHaveBeenCalledWith(
                { payment_intent: "pi_3Pxyz0001", amount: 12000, reason: "requested_by_customer", metadata: { transactionId: "tx-online" } },
                { idempotencyKey: "refund:tx-online:0:12000" }
            );

            expect(prisma.transaction.update).not.toHaveBeenCalled();

            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        type: "REFUND",
                        refundOfId: "tx-online",
                        totalAmount: -120,
                        paymentMethod: "ONLINE",
                        paymentType: "CARD",
                        payments: { create: [{ method: "CARD", amount: -120 }] },
                    }),
                })
            );

            expect(prisma.reservation.update).toHaveBeenCalledWith({
                where: { id: "res-online" },
                data: {
                    paymentStatus: "REFUNDED",
                    status: "CANCELLED",
                    cancellationReason: "Zwrot środków za transakcję #TRX-20261026-0042",
                },
            });

            expect(auditSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "TRANSACTION_REFUND",
                    entityId: "tx-online",
                    newValues: expect.objectContaining({
                        stripeRefundId: "re_real_stripe_999",
                        amount: 120,
                        isFullRefund: true,
                    }),
                })
            );
            expect(res.success).toBe(true);
        });

        it("częściowy zwrot gotówki za zrealizowaną wizytę: wizyta pozostaje COMPLETED, status płatności bez zmian", async () => {
            vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();
            vi.mocked(prisma.transaction.findUnique).mockResolvedValue({
                id: "tx-onsite",
                number: "TRX-20261026-0077",
                type: "APPOINTMENT",
                totalAmount: 90,
                paymentMethod: "ON_SITE",
                paymentType: null,
                notes: "Rachunek przy fotelu",
                userId: "user-client-2",
                payments: [
                    { method: "CARD", amount: 60 },
                    { method: "CASH", amount: 30 },
                ],
                refunds: [],
                reservation: { id: "res-onsite", status: "COMPLETED", paymentStatus: "PAID" },
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>);
            vi.mocked(prisma.transaction.create).mockResolvedValue({ id: "rf-partial" } as never);

            const res = await refundTransaction("tx-onsite", "Reklamacja konturowania", { amount: 30, method: "CASH" });

            expect(stripe.refunds.create).not.toHaveBeenCalled();
            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        type: "REFUND",
                        totalAmount: -30,
                        paymentType: "CASH",
                        payments: { create: [{ method: "CASH", amount: -30 }] },
                    }),
                })
            );
            expect(prisma.reservation.update).not.toHaveBeenCalled();
            expect(res.success).toBe(true);
            expect(res.isFullRefund).toBe(false);
        });

        it("domyślna forma zwrotu przy płatności dzielonej = dominująca linia płatności", async () => {
            vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();
            vi.mocked(prisma.transaction.findUnique).mockResolvedValue({
                id: "tx-split",
                number: "TRX-SPLIT",
                type: "APPOINTMENT",
                totalAmount: 100,
                paymentMethod: "ON_SITE",
                paymentType: null,
                payments: [
                    { method: "CASH", amount: 20 },
                    { method: "BLIK", amount: 80 },
                ],
                refunds: [{ totalAmount: -10 }],
                reservation: { id: "res-split", status: "COMPLETED", paymentStatus: "PAID" },
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>);
            vi.mocked(prisma.transaction.create).mockResolvedValue({ id: "rf-rest" } as never);

            const res = await refundTransaction("tx-split");

            expect(prisma.transaction.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        totalAmount: -90,
                        paymentType: "BLIK",
                        payments: { create: [{ method: "BLIK", amount: -90 }] },
                    }),
                })
            );
            expect(prisma.reservation.update).toHaveBeenCalledWith({
                where: { id: "res-split" },
                data: { paymentStatus: "REFUNDED" },
            });
            expect(res.isFullRefund).toBe(true);
        });

        it("odrzuca zwrot większy niż pozostała kwota", async () => {
            vi.mocked(prisma.transaction.findUnique).mockResolvedValue({
                id: "tx-limit",
                type: "APPOINTMENT",
                totalAmount: 50,
                paymentMethod: "ON_SITE",
                payments: [{ method: "CASH", amount: 50 }],
                refunds: [{ totalAmount: -20 }],
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>);

            const res = await refundTransaction("tx-limit", undefined, { amount: 40 });

            expect(res.error).toBe("Maksymalna kwota do zwrotu to 30.00 zł.");
            expect(prisma.transaction.create).not.toHaveBeenCalled();
        });

        it("powinien zwrócić błąd gdy Stripe odrzuci zwrot i nie zapisywać korekty w księdze", async () => {
            process.env.STRIPE_SECRET_KEY = "sk_test_mocked";

            vi.mocked(prisma.transaction.findUnique).mockResolvedValue({
                id: "tx-online-fail",
                number: "TRX-20261026-0088",
                type: "APPOINTMENT",
                totalAmount: 150,
                paymentMethod: "ONLINE",
                notes: "PI: pi_already_refunded_or_invalid",
                payments: [{ method: "CARD", amount: 150 }],
                refunds: [],
            } as unknown as Awaited<ReturnType<typeof prisma.transaction.findUnique>>);

            vi.mocked(stripe.refunds.create).mockRejectedValue(new Error("Charge has already been refunded."));

            const res = await refundTransaction("tx-online-fail");

            expect(res).toEqual({
                error: "Błąd realizacji zwrotu w Stripe: Charge has already been refunded.",
            });
            expect(prisma.transaction.create).not.toHaveBeenCalled();
            expect(prisma.reservation.update).not.toHaveBeenCalled();
        });
    });
});
