"use server";

import { computeCheckoutTotals } from "@/lib/finance/checkout-totals";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { checkoutAccessFor, validateChairCheckoutScope } from "@/lib/staff/chair-policy";
import { withAdvisoryLock } from "@/lib/db/locks";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { revalidatePath } from "next/cache";
import type { PosPaymentType, PaymentMethod } from "@prisma/client";
import {
    generateTransactionNumber,
    normalizePaymentLines,
    paymentLinesCreateInput,
    resolveSinglePaymentType,
    roundMoney,
    type PaymentLineInput,
} from "@/lib/finance/ledger";
import { isInClosedShift } from "@/lib/finance/cash-drawer";
import { servicesDueAtCheckout } from "@/lib/reservations/service-change";
import { notifyUser } from "@/lib/notifications/notify-user";

export interface CheckoutServiceItem {
    id: string;
    name: string;
    duration: number;
    price: number;
}

export interface AppointmentCheckoutDetails {
    reservation: {
        id: string;
        startTime: string;
        endTime: string;
        totalPrice: number;
        paymentMethod: string;
        paymentStatus: string;
        status: string;
        internalNotes?: string | null;
        user: {
            id: string;
            fullName: string;
            email: string | null;
            phone: string;
            avatarUrl?: string | null;
            isVip: boolean;
            vipPlanName?: string | null;
        };
        barber: {
            id: string;
            name: string;
            role: string;
        };
        services: CheckoutServiceItem[];
        serviceIds: string[];
    };
    existingTransaction?: {
        id: string;
        number: string;
        totalAmount: number;
        discountAmount: number;
        tipAmount: number;
        paymentType?: string | null;
        paymentMethod: string;
        payments: { method: string; amount: number }[];
    } | null;
    servicesPrepaidOnline: boolean;
    prepaidOnlineAmount: number;
    servicesDue: number;
    checkoutScope: "FULL" | "CHAIR";
}

export interface FinalizeCheckoutInput {
    reservationId: string;
    discountType: "NONE" | "PERCENTAGE" | "FIXED";
    discountValue: number;
    tipAmount: number;
    payments?: PaymentLineInput[];
    paymentType?: PosPaymentType;
    paymentMethod?: PaymentMethod;
    notes?: string;
}

export interface FinalizeCheckoutResult {
    success?: boolean;
    transactionNumber?: string;
    totalAmount?: number;
    error?: string;
}

/**
 * Pobiera dane do rachunku wizyty (usługi, klient, status VIP, istniejąca transakcja).
 */
export async function getAppointmentCheckoutDetails(
    reservationId: string
): Promise<{ data?: AppointmentCheckoutDetails; error?: string }> {
    try {
        const actor = await assertPermission("MANAGE_APPOINTMENTS");

        const reservation = await prisma.reservation.findUnique({
                where: { id: reservationId },
                include: {
                    user: {
                        include: {
                            subscriptions: {
                                where: { status: "ACTIVE" },
                                include: { plan: true },
                                take: 1,
                            },
                        },
                    },
                    barber: {
                        select: { id: true, name: true, role: true },
                    },
                    services: {
                        include: {
                            service: {
                                select: { name: true },
                            },
                        },
                    },
                    transaction: {
                        select: {
                            id: true,
                            number: true,
                            totalAmount: true,
                            discountAmount: true,
                            tipAmount: true,
                            paymentType: true,
                            paymentMethod: true,
                            payments: { select: { method: true, amount: true } },
                        },
                    },
                },
            });

        if (!reservation) {
            return { error: "Nie znaleziono rezerwacji w systemie." };
        }
        const access = checkoutAccessFor(actor, reservation.barberId);
        if (!access.allowed) {
            return { error: access.error };
        }

        const activeSub = reservation.user.subscriptions[0];
        const isVip = Boolean(activeSub);

        const phone = `${reservation.user.phonePrefix || "+48"} ${reservation.user.phoneBody || ""}`.trim();

        const formattedDetails: AppointmentCheckoutDetails = {
            reservation: {
                id: reservation.id,
                startTime: reservation.startTime.toISOString(),
                endTime: reservation.endTime.toISOString(),
                totalPrice: Number(reservation.totalPrice),
                paymentMethod: reservation.paymentMethod,
                paymentStatus: reservation.paymentStatus,
                status: reservation.status,
                internalNotes: reservation.internalNotes,
                user: {
                    id: reservation.user.id,
                    fullName: reservation.user.fullName || "Klient Salonu",
                    email: reservation.user.email,
                    phone,
                    avatarUrl: reservation.user.avatarUrl,
                    isVip,
                    vipPlanName: activeSub?.plan?.name || null,
                },
                barber: {
                    id: reservation.barber.id,
                    name: reservation.barber.name,
                    role: reservation.barber.role || "Barber",
                },
                serviceIds: Array.from(new Set(reservation.services.map((s) => s.serviceId))),
                services: reservation.services.map((s) => ({
                    id: s.id,
                    name: s.service.name,
                    duration: s.duration,
                    price: Number(s.priceAtBooking),
                })),
            },
            existingTransaction: reservation.transaction
                ? {
                      id: reservation.transaction.id,
                      number: reservation.transaction.number,
                      totalAmount: Number(reservation.transaction.totalAmount),
                      discountAmount: Number(reservation.transaction.discountAmount),
                      tipAmount: Number(reservation.transaction.tipAmount),
                      paymentType: reservation.transaction.paymentType,
                      paymentMethod: reservation.transaction.paymentMethod,
                      payments: reservation.transaction.payments.map((p) => ({
                          method: p.method,
                          amount: Number(p.amount),
                      })),
                  }
                : null,
            servicesPrepaidOnline: reservation.transaction?.paymentMethod === "ONLINE",
            prepaidOnlineAmount: reservation.transaction?.paymentMethod === "ONLINE" ? Number(reservation.transaction.totalAmount) : 0,
            servicesDue: servicesDueAtCheckout(
                reservation.services.reduce((acc, s) => acc + Number(s.priceAtBooking), 0),
                reservation.transaction?.paymentMethod === "ONLINE" ? Number(reservation.transaction.totalAmount) : 0
            ),
            checkoutScope: access.scope === "OWN_CHAIR" ? "CHAIR" : "FULL",
        };

        return { data: formattedDetails };
    } catch (err) {
        console.error("Błąd pobierania danych do rachunku wizyty:", err);
        return { error: err instanceof Error ? err.message : "Wystąpił błąd podczas pobierania rachunku." };
    }
}

/**
 * Finalizuje rachunek wizyty – księga append-only. Rozliczane są wyłącznie zarezerwowane usługi i napiwek:
 * - liczy rabat ręczny (recepcja), napiwek i kwotę do zapłaty,
 * - przyjmuje płatność dzieloną (gotówka + karta + BLIK) – suma linii == kwota,
 * - wizyty opłacone online: transakcja Stripe pozostaje nietknięta, napiwek trafia do osobnej
 *   transakcji typu TIP (sam napiwek) albo APPOINTMENT (dopłata za zmianę usług + napiwek),
 * - nie modyfikuje transakcji z zamkniętej zmiany kasowej.
 */
export async function finalizeAppointmentCheckoutAction(
    input: FinalizeCheckoutInput
): Promise<FinalizeCheckoutResult> {
    const adminUser = await assertPermission("MANAGE_APPOINTMENTS");

    if (!input.reservationId) {
        return { error: "Brak identyfikatora rezerwacji." };
    }

    let checkout: FinalizeCheckoutResult;
    let receipt: { userId: string; barberName: string; number: string; total: number; tip: number } | null = null;

    try {
        checkout = await withAdvisoryLock(`appointment_checkout:${input.reservationId}`, async (tx) => {
            const reservation = await tx.reservation.findUnique({
                where: { id: input.reservationId },
                include: {
                    user: true,
                    barber: true,
                    services: {
                        include: { service: { select: { name: true } } },
                    },
                    transaction: {
                        include: { items: true, refunds: { select: { id: true } } },
                    },
                },
            });

            if (!reservation) {
                return { error: "Rezerwacja nie istnieje w bazie danych." };
            }

            if (reservation.status === "CANCELLED" || reservation.status === "NO_SHOW") {
                return { error: "Nie można rozliczyć anulowanej wizyty lub wizyty No-Show." };
            }

            const access = checkoutAccessFor(adminUser, reservation.barberId);
            if (!access.allowed) {
                return { error: access.error };
            }
            const scopeError = validateChairCheckoutScope(access.scope, {
                discountType: input.discountType,
                discountValue: input.discountValue,
            });
            if (scopeError) {
                return { error: scopeError };
            }

            const existing = reservation.transaction;
            const servicesPrepaidOnline = existing?.paymentMethod === "ONLINE";

            if (existing && !servicesPrepaidOnline) {
                if (existing.refunds.length > 0) {
                    return { error: "Do tej transakcji wystawiono już zwrot. Rozliczenie jest zamknięte." };
                }
                if (await isInClosedShift(tx, existing.createdAt)) {
                    return {
                        error: `Transakcja ${existing.number} należy do zamkniętej zmiany kasowej i nie może być zmieniona. Skoryguj ją zwrotem w Transakcjach.`,
                    };
                }
            }

            const servicesTotal = roundMoney(reservation.services.reduce((acc, s) => acc + Number(s.priceAtBooking), 0));
            const prepaidOnlineAmount = servicesPrepaidOnline ? Number(existing!.totalAmount) : 0;
            const servicesSubtotal = servicesDueAtCheckout(servicesTotal, prepaidOnlineAmount);
            const totals = computeCheckoutTotals({
                servicesSubtotal,
                manual: { type: input.discountType, value: input.discountValue },
                tip: input.tipAmount,
            });
            const grossSubtotal = totals.servicesSubtotal;
            const discountAmount = totals.discountAmount;
            const tipAmount = totals.tip;
            const finalTotalAmount = totals.total;

            const rawLines: PaymentLineInput[] =
                input.payments && input.payments.length > 0
                    ? input.payments
                    : [{ method: input.paymentType ?? "CASH", amount: finalTotalAmount }];
            const paymentLines = normalizePaymentLines(rawLines, finalTotalAmount);
            if (!paymentLines.ok) {
                return { error: paymentLines.error };
            }
            const singlePaymentType = resolveSinglePaymentType(paymentLines.lines);

            const surchargeItems =
                servicesPrepaidOnline && servicesSubtotal > 0
                    ? [
                          {
                              serviceName: `Dopłata za zmianę usług (opłacono online ${prepaidOnlineAmount.toFixed(2)} zł)`,
                              quantity: 1,
                              unitPrice: servicesSubtotal,
                              totalPrice: servicesSubtotal,
                              listPrice: servicesSubtotal,
                              discountAmount: 0,
                              discountSource: null,
                              promotionId: null,
                          },
                      ]
                    : [];
            const serviceSaleItems = servicesPrepaidOnline
                ? surchargeItems
                : reservation.services.map((s) => ({
                      serviceName: s.service.name,
                      quantity: 1,
                      unitPrice: s.priceAtBooking,
                      totalPrice: s.priceAtBooking,
                      listPrice: s.listPrice ?? s.priceAtBooking,
                      discountAmount: s.discountAmount,
                      discountSource: s.promotionId ? ("PROMOTION" as const) : null,
                      promotionId: s.promotionId,
                  }));
            const paymentMethod: PaymentMethod = "ON_SITE";
            const defaultNote = `Rachunek przy fotelu: ${reservation.barber.name}`;
            let transactionNumber: string;

            if (servicesPrepaidOnline) {
                if (finalTotalAmount > 0) {
                    transactionNumber = await generateTransactionNumber(tx);
                    await tx.transaction.create({
                        data: {
                            number: transactionNumber,
                            userId: reservation.userId,
                            totalAmount: finalTotalAmount,
                            discountAmount,
                            tipAmount,
                            paymentMethod,
                            paymentType: singlePaymentType,
                            type: servicesSubtotal > 0 ? "APPOINTMENT" : "TIP",
                            barberId: reservation.barberId,
                            notes:
                                input.notes?.trim() ||
                                (servicesSubtotal > 0 ? `Dopłata za zmianę usług i napiwek do wizyty opłaconej online (${existing!.number})` : `Napiwek do wizyty opłaconej online (${existing!.number})`),
                            items: { create: serviceSaleItems },
                            payments: { create: paymentLinesCreateInput(paymentLines.lines) },
                        },
                    });
                } else {
                    transactionNumber = existing!.number;
                }
            } else if (existing) {
                transactionNumber = existing.number;
                await tx.saleItem.deleteMany({ where: { transactionId: existing.id } });
                await tx.transactionPayment.deleteMany({ where: { transactionId: existing.id } });
                await tx.transaction.update({
                    where: { id: existing.id },
                    data: {
                        totalAmount: finalTotalAmount,
                        discountAmount,
                        tipAmount,
                        paymentMethod,
                        paymentType: singlePaymentType,
                        barberId: reservation.barberId,
                        notes: input.notes?.trim() || defaultNote,
                        items: { create: serviceSaleItems },
                        payments: { create: paymentLinesCreateInput(paymentLines.lines) },
                    },
                });
            } else {
                transactionNumber = await generateTransactionNumber(tx);
                await tx.transaction.create({
                    data: {
                        number: transactionNumber,
                        userId: reservation.userId,
                        totalAmount: finalTotalAmount,
                        discountAmount,
                        tipAmount,
                        paymentMethod,
                        paymentType: singlePaymentType,
                        type: "APPOINTMENT",
                        reservationId: reservation.id,
                        barberId: reservation.barberId,
                        notes: input.notes?.trim() || defaultNote,
                        items: { create: serviceSaleItems },
                        payments: { create: paymentLinesCreateInput(paymentLines.lines) },
                    },
                });
            }

            await tx.reservation.update({
                where: { id: reservation.id },
                data: {
                    status: "COMPLETED",
                    paymentStatus: "PAID",
                    ...(servicesPrepaidOnline ? {} : { paymentMethod }),
                },
            });

            await recordAuditLog({
                tx,
                userId: adminUser.id,
                action: "APPOINTMENT_CHECKOUT_COMPLETED",
                entity: "Reservation",
                entityId: reservation.id,
                newValues: {
                    reservationId: reservation.id,
                    transactionNumber,
                    servicesPrepaidOnline,
                    grossSubtotal,
                    discountAmount,
                    discountType: input.discountType,
                    discountValue: input.discountValue,
                    tipAmount,
                    totalAmount: finalTotalAmount,
                    payments: paymentLines.lines,
                    barberId: reservation.barberId,
                    barberName: reservation.barber.name,
                    userId: reservation.userId,
                },
                reason: "Finalizacja rachunku wizyty",
            });

            receipt = { userId: reservation.userId, barberName: reservation.barber.name, number: transactionNumber, total: finalTotalAmount, tip: tipAmount };
            return {
                success: true,
                transactionNumber,
                totalAmount: finalTotalAmount,
            };
        });
    } catch (error) {
        console.error("Błąd podczas finalizacji rachunku wizyty:", error);
        return { error: "Wystąpił nieoczekiwany błąd podczas rozliczania wizyty." };
    }

    revalidatePath("/admin/calendar");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/reports");
    revalidatePath("/profile/appointments");
    revalidatePath("/staff/my-chair");

    const done = receipt as { userId: string; barberName: string; number: string; total: number; tip: number } | null;
    if (done) {
        const amount = (n: number) => `${n.toFixed(2).replace(".", ",")} zł`;
        await notifyUser(done.userId, {
            title: "Dziękujemy za wizytę!",
            message: `Wizyta u ${done.barberName} rozliczona. Rachunek ${done.number}: ${amount(done.total)}${done.tip > 0 ? `, w tym napiwek ${amount(done.tip)}` : ""}.`,
            type: "PAYMENT",
            linkUrl: "/profile/appointments",
        });
    }
    return checkout;
}
