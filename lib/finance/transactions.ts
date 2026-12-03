import { prisma } from "@/lib/prisma";
import { addSplit, EMPTY_SPLIT, splitRefund, splitSaleRevenue, type RevenueSplit } from "@/lib/finance/tips";
import type { Prisma, PosPaymentType, PaymentMethod, TransactionType } from "@prisma/client";
import { generateTransactionNumber, paymentLinesCreateInput, roundMoney } from "@/lib/finance/ledger";

export interface CreateAppointmentTransactionOptions {
    paymentMethod?: PaymentMethod;
    paymentType?: PosPaymentType;
    notes?: string;
    client?: Prisma.TransactionClient;
}

export interface TransactionRevenueInput {
    id: string;
    totalAmount: Prisma.Decimal | number;
    type: TransactionType;
    notes?: string | null;
    reservationId?: string | null;
    refundOf?: { type: TransactionType } | null;
    tipAmount?: Prisma.Decimal | number | null;
    items?: { productId?: string | null; totalPrice: Prisma.Decimal | number }[];
}

export interface ReservationRevenueInput {
    id: string;
    totalPrice: Prisma.Decimal | number;
    status: string;
    paymentStatus?: string | null;
}

export interface DashboardRevenueSummary {
    serviceRevenue: number;
    productRevenue: number;
    membershipRevenue: number;
    tipRevenue: number;
    totalRevenue: number;
    refundedAmount: number;
}

/**
 * Zapewnia istnienie rekordu Transaction dla danej rezerwacji (wizyty w salonie lub online).
 * Jeśli transakcja już istnieje, zwraca istniejący rekord bez duplikowania.
 */
export async function ensureAppointmentTransaction(
    reservationId: string,
    options?: CreateAppointmentTransactionOptions
) {
    const db = options?.client ?? prisma;

    const existingTrx = await db.transaction.findUnique({
        where: { reservationId },
        include: { items: true },
    });

    if (existingTrx) {
        return existingTrx;
    }

    const reservation = await db.reservation.findUnique({
        where: { id: reservationId },
        include: {
            services: {
                include: { service: { select: { name: true } } },
            },
            user: { select: { id: true } },
        },
    });

    if (!reservation) {
        throw new Error(`Nie znaleziono rezerwacji o ID: ${reservationId}`);
    }

    const trxNumber = await generateTransactionNumber(db);

    const paymentMethod: PaymentMethod = options?.paymentMethod ?? reservation.paymentMethod ?? "ON_SITE";
    const paymentType: PosPaymentType =
        options?.paymentType ?? (paymentMethod === "ONLINE" ? "CARD" : "CASH");
    const total = roundMoney(Number(reservation.totalPrice));

    return db.transaction.create({
        data: {
            number: trxNumber,
            userId: reservation.userId,
            totalAmount: reservation.totalPrice,
            discountAmount: 0,
            paymentMethod,
            paymentType,
            type: "APPOINTMENT",
            reservationId: reservation.id,
            barberId: reservation.barberId,
            notes: options?.notes ?? (paymentMethod === "ONLINE" ? "Płatność online" : "Płatność w salonie"),
            items: {
                create: reservation.services.map((s) => ({
                    serviceName: s.service.name,
                    quantity: 1,
                    unitPrice: s.priceAtBooking,
                    totalPrice: s.priceAtBooking,
                })),
            },
            payments: {
                create: total > 0 ? paymentLinesCreateInput([{ method: paymentType, amount: total }]) : [],
            },
        },
        include: { items: true },
    });
}

/**
 * Przychody salonu z podziałem na usługi, produkty, pakiety Klubu VIP i napiwki.
 * Zwrot to osobny wpis REFUND z ujemną kwotą, liczony w okresie zwrotu i odejmowany od kategorii transakcji pierwotnej,
 * więc raport za zamknięty dzień nie zmienia się wstecz. Uwzględnia też rezerwacje CONFIRMED/COMPLETED bez rekordu Transaction.
 */
export function calculateTurnover(
    transactions: TransactionRevenueInput[],
    reservations: ReservationRevenueInput[] = []
): DashboardRevenueSummary {
    let split: RevenueSplit = { ...EMPTY_SPLIT };
    let refundedAmount = 0;
    const coveredReservationIds = new Set<string>();

    for (const tx of transactions) {
        const amount = Number(tx.totalAmount);
        if (tx.reservationId) coveredReservationIds.add(tx.reservationId);

        if (tx.type === "REFUND") {
            refundedAmount += Math.abs(amount);
            split = addSplit(split, splitRefund(amount, tx.refundOf?.type));
            continue;
        }
        const items = tx.items ?? null;
        split = addSplit(
            split,
            splitSaleRevenue({
                type: tx.type,
                totalAmount: amount,
                tipAmount: Number(tx.tipAmount ?? 0),
                productItemsTotal: (items ?? []).filter((i) => i.productId).reduce((a, i) => a + Number(i.totalPrice), 0),
                itemsCount: items ? items.length : 1,
            })
        );
    }

    let serviceRevenue = split.service;
    for (const res of reservations) {
        if (
            (res.status === "CONFIRMED" || res.status === "COMPLETED") &&
            res.paymentStatus !== "REFUNDED" &&
            !coveredReservationIds.has(res.id)
        ) {
            serviceRevenue += Number(res.totalPrice);
        }
    }

    return {
        serviceRevenue: roundMoney(serviceRevenue),
        productRevenue: roundMoney(split.product),
        membershipRevenue: roundMoney(split.membership),
        tipRevenue: roundMoney(split.tip),
        totalRevenue: roundMoney(serviceRevenue + split.product + split.membership + split.tip),
        refundedAmount: roundMoney(refundedAmount),
    };
}
