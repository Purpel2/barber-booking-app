/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { getFinancialOverviewReport, getCashDrawerStatus, getBarberCommissionsReport, updateBarberCommissionRate } from "@/app/admin/reports/actions";
import { recordAuditLog } from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        transaction: {
            findMany: vi.fn(),
        },
        transactionPayment: {
            findMany: vi.fn(),
        },
        reservation: {
            groupBy: vi.fn().mockResolvedValue([]),
            count: vi.fn(),
            findMany: vi.fn(),
        },
        cashShiftClose: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
            create: vi.fn(),
        },
        barber: {
            findMany: vi.fn(),
        },
        barberCommissionRate: {
            create: vi.fn(),
        },
        $executeRaw: vi.fn(),
        $transaction: vi.fn(),
    };
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma));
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

describe("Raporty obrotu, kasetka i prowizje barberów", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("1. Raport obrotów i struktury płatności (getFinancialOverviewReport)", () => {
        it("poprawnie agreguje obroty, rozdziela metody płatności i wylicza AOV", async () => {
            (prisma.transaction.findMany as any).mockResolvedValue([
                {
                    id: "tx-1",
                    totalAmount: 120,
                    tipAmount: 20,
                    paymentMethod: "ON_SITE",
                    paymentType: "CASH",
                    type: "APPOINTMENT",
                    items: [],
                    payments: [{ method: "CASH", amount: 120 }],
                    createdAt: new Date("2026-10-15T12:00:00Z"),
                },
                {
                    id: "tx-2",
                    totalAmount: 80,
                    tipAmount: 0,
                    paymentMethod: "ON_SITE",
                    paymentType: "CARD",
                    type: "PRODUCT_SALE",
                    items: [{ productId: "prod-1", totalPrice: 80 }],
                    payments: [{ method: "CARD", amount: 80 }],
                    createdAt: new Date("2026-10-15T14:00:00Z"),
                },
                {
                    id: "tx-3",
                    totalAmount: 200,
                    tipAmount: 10,
                    paymentMethod: "ONLINE",
                    paymentType: null,
                    type: "APPOINTMENT",
                    items: [],
                    payments: [{ method: "CARD", amount: 200 }],
                    createdAt: new Date("2026-10-16T10:00:00Z"),
                },
            ]);

            (prisma.reservation.count as any).mockResolvedValue(2);

            const report = await getFinancialOverviewReport({ preset: "month" });

            expect(report.totalRevenue).toBe(400);
            expect(report.servicesRevenue).toBe(290);
            expect(report.productsRevenue).toBe(80);
            expect(report.transactionsCount).toBe(3);
            expect(report.totalTips).toBe(30);
            expect(report.averageOrderValue).toBe(133.33);

            expect(report.paymentBreakdown.cash).toBe(120);
            expect(report.paymentBreakdown.card).toBe(80);
            expect(report.paymentBreakdown.online).toBe(200);

            expect(report.dailyTrend).toHaveLength(2);
        });

        it("split tender i zwroty: kasa/karta z linii płatności, REFUND w dniu zwrotu obciąża kategorię oryginału", async () => {
            (prisma.transaction.findMany as any).mockResolvedValue([
                {
                    id: "tx-split",
                    totalAmount: 150,
                    tipAmount: 0,
                    paymentMethod: "ON_SITE",
                    paymentType: null,
                    type: "APPOINTMENT",
                    items: [],
                    payments: [
                        { method: "CASH", amount: 50 },
                        { method: "CARD", amount: 100 },
                    ],
                    createdAt: new Date("2026-10-15T12:00:00Z"),
                },
                {
                    id: "rf-1",
                    totalAmount: -30,
                    tipAmount: 0,
                    paymentMethod: "ON_SITE",
                    paymentType: "CASH",
                    type: "REFUND",
                    refundOf: { type: "APPOINTMENT" },
                    items: [],
                    payments: [{ method: "CASH", amount: -30 }],
                    createdAt: new Date("2026-10-17T09:00:00Z"),
                },
            ]);
            (prisma.reservation.count as any).mockResolvedValue(1);

            const report = await getFinancialOverviewReport({ preset: "month" });

            expect(report.totalRevenue).toBe(120);
            expect(report.servicesRevenue).toBe(120);
            expect(report.paymentBreakdown.cash).toBe(20);
            expect(report.paymentBreakdown.card).toBe(100);
            expect(report.transactionsCount).toBe(1);
            const refundDay = report.dailyTrend.find((d) => d.date === "2026-10-17");
            expect(refundDay?.total).toBe(-30);
            expect(report.dailyTrend.find((d) => d.date === "2026-10-15")?.total).toBe(150);
        });
    });

    describe("2. Stan kasetki kasowej POS (getCashDrawerStatus)", () => {
        it("oblicza oczekiwaną gotówkę w kasetce na podstawie stanu początkowego i wpłat gotówkowych", async () => {
            (prisma.cashShiftClose.findFirst as any).mockResolvedValue({
                id: "close-prev",
                closedAt: new Date("2026-10-20T08:00:00Z"),
                openingCash: 200,
                actualCash: 250,
                difference: 0,
                notes: null,
                closedByUser: { fullName: "Kierownik Jan" },
            });

            (prisma.transactionPayment.findMany as any).mockResolvedValue([
                { amount: 100 },
                { amount: 180 },
                { amount: -30 },
            ]);

            const status = await getCashDrawerStatus();

            expect(status.lastClose?.actualCash).toBe(250);
            expect(status.currentShift.openingCash).toBe(250);
            expect(status.currentShift.cashRevenueSinceClose).toBe(250);
            expect(status.currentShift.expectedCashInDrawer).toBe(500);
            expect(status.currentShift.cashTransactionsCount).toBe(3);

            expect(prisma.transactionPayment.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: {
                        method: "CASH",
                        transaction: {
                            paymentMethod: "ON_SITE",
                            createdAt: { gt: new Date("2026-10-20T08:00:00Z") },
                        },
                    },
                })
            );
        });
    });

    describe("4. Prowizje fryzjerów (getBarberCommissionsReport)", () => {
        it("nalicza prowizję od usług, kosmetyków oraz 100% napiwków wg stawek fryzjera", async () => {
            (prisma.barber.findMany as any).mockResolvedValue([
                {
                    id: "barber-adam",
                    name: "Adam",
                    imageUrl: null,
                    commissionRates: [
                        {
                            effectiveFrom: new Date("2026-01-01T00:00:00Z"),
                            serviceCommissionPercent: 50.0,
                            productCommissionPercent: 15.0,
                        },
                    ],
                },
                {
                    id: "barber-tomasz",
                    name: "Tomasz",
                    imageUrl: null,
                    commissionRates: [],
                },
            ]);

            const d = (iso: string) => new Date(iso);
            (prisma.transaction.findMany as any).mockResolvedValue([
                {
                    id: "t1", number: "TRX-1", createdAt: d("2026-11-05T10:00:00Z"), type: "APPOINTMENT", barberId: "barber-adam",
                    totalAmount: 175, tipAmount: 15,
                    items: [{ productId: null, totalPrice: 100 }, { productId: "pomade-1", totalPrice: 60 }], refundOf: null,
                },
                {
                    id: "t2", number: "TRX-2", createdAt: d("2026-11-06T10:00:00Z"), type: "APPOINTMENT", barberId: "barber-tomasz",
                    totalAmount: 200, tipAmount: 0, items: [{ productId: null, totalPrice: 200 }], refundOf: null,
                },
                {
                    id: "t3", number: "TRX-3", createdAt: d("2026-11-06T11:00:00Z"), type: "PRODUCT_SALE", barberId: "barber-tomasz",
                    totalAmount: 50, tipAmount: 0, items: [{ productId: "wax-1", totalPrice: 50 }], refundOf: null,
                },
                {
                    id: "t4", number: "RF-1", createdAt: d("2026-11-07T10:00:00Z"), type: "REFUND", barberId: "barber-tomasz",
                    totalAmount: -100, tipAmount: 0, items: [],
                    refundOf: { type: "APPOINTMENT", totalAmount: 200, tipAmount: 0, items: [{ productId: null, totalPrice: 200 }] },
                },
            ]);
            (prisma.reservation.groupBy as any).mockResolvedValue([
                { barberId: "barber-adam", _count: { _all: 1 } },
                { barberId: "barber-tomasz", _count: { _all: 1 } },
            ]);

            const report = await getBarberCommissionsReport({ preset: "month" });

            expect(report).toHaveLength(2);

            const adam = report.find((b) => b.barberId === "barber-adam")!;
            expect(adam.appointmentsCount).toBe(1);
            expect(adam.serviceRevenue).toBe(100);
            expect(adam.serviceCommissionPercent).toBe(50);
            expect(adam.serviceCommissionAmount).toBe(50);
            expect(adam.productRevenue).toBe(60);
            expect(adam.productCommissionPercent).toBe(15);
            expect(adam.productCommissionAmount).toBe(9);
            expect(adam.tipsTotal).toBe(15);
            expect(adam.totalPayout).toBe(74);

            const tomasz = report.find((b) => b.barberId === "barber-tomasz")!;
            expect(tomasz.serviceRevenue).toBe(100);
            expect(tomasz.refundsDeducted).toBe(100);
            expect(tomasz.serviceCommissionAmount).toBe(40);
            expect(tomasz.productRevenue).toBe(50);
            expect(tomasz.productCommissionAmount).toBe(5);
            expect(tomasz.totalPayout).toBe(45);
        });
    });

    describe("5. Aktualizacja stawek prowizji (updateBarberCommissionRate)", () => {
        it("odrzuca wartości procentowe spoza zakresu 0 - 100%", async () => {
            const res = await updateBarberCommissionRate({
                barberId: "b-1",
                serviceCommissionPercent: 120,
                productCommissionPercent: 10,
            });

            expect(res.error).toContain("0 - 100%");
        });

        it("zapisuje nową stawkę i rejestruje wpis w audycie", async () => {
            (prisma.barberCommissionRate.create as any).mockResolvedValue({
                id: "rate-new",
            });

            const res = await updateBarberCommissionRate({
                barberId: "barber-adam",
                serviceCommissionPercent: 55,
                productCommissionPercent: 20,
                notes: "Premia kwartalna",
            });

            expect(res.success).toBe(true);
            expect(prisma.barberCommissionRate.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    barberId: "barber-adam",
                    serviceCommissionPercent: 55,
                    productCommissionPercent: 20,
                    notes: "Premia kwartalna",
                }),
            });

            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "COMMISSION_RATE_UPDATED",
                    entity: "BarberCommissionRate",
                })
            );
        });
    });
});
