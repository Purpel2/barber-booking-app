"use server";

import { computeCheckoutTotals } from "@/lib/finance/checkout-totals";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { checkoutAccessFor, validateChairCheckoutScope } from "@/lib/staff/chair-policy";
import { toWarsawDayKey, withAdvisoryLock } from "@/lib/db/locks";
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
import { createManualAppointment } from "./actions";
import { getRangeAvailability } from "@/lib/booking/range-availability";
import { blockMinutesFor } from "@/lib/booking/service-durations";
import { servicesDueAtCheckout } from "@/lib/reservations/service-change";
import { buildRebookWeeks, REBOOK_WEEKS, rebookWeekDays, type RebookWeek } from "@/lib/booking/rebook-week";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";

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
    hasLegacyProductLines: boolean;
    checkoutScope: "FULL" | "CHAIR";
}

export interface RebookInput {
    date: string;
    time: string;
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
    rebook?: RebookInput | null;
}

export interface FinalizeCheckoutResult {
    success?: boolean;
    transactionNumber?: string;
    totalAmount?: number;
    error?: string;
    rebook?: { success: true; reservationId: string; date: string; time: string } | { success: false; error: string };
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
                            items: { where: { productId: { not: null } }, select: { id: true }, take: 1 },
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
            hasLegacyProductLines: (reservation.transaction?.items.length ?? 0) > 0,
            checkoutScope: access.scope === "OWN_CHAIR" ? "CHAIR" : "FULL",
        };

        return { data: formattedDetails };
    } catch (err) {
        console.error("Błąd pobierania danych do rachunku wizyty:", err);
        return { error: err instanceof Error ? err.message : "Wystąpił błąd podczas pobierania rachunku." };
    }
}

/**
 * Finalizuje rachunek wizyty — księga append-only. Rozliczane są wyłącznie zarezerwowane usługi i napiwek:
 * - liczy rabat ręczny (recepcja), napiwek i kwotę do zapłaty,
 * - przyjmuje płatność dzieloną (gotówka + karta + BLIK) — suma linii == kwota,
 * - wizyty opłacone online: transakcja Stripe pozostaje nietknięta, napiwek trafia do osobnej
 *   transakcji typu TIP (sam napiwek) albo APPOINTMENT (dopłata za zmianę usług + napiwek),
 * - nie zmienia rachunków z pozycjami kosmetyków sprzed wyłączenia sprzedaży,
 * - nie modyfikuje transakcji z zamkniętej zmiany kasowej,
 * - opcjonalnie od razu umawia kolejną wizytę (rebooking).
 */
export async function finalizeAppointmentCheckoutAction(
    input: FinalizeCheckoutInput
): Promise<FinalizeCheckoutResult> {
    const adminUser = await assertPermission("MANAGE_APPOINTMENTS");

    if (!input.reservationId) {
        return { error: "Brak identyfikatora rezerwacji." };
    }

    let checkout: FinalizeCheckoutResult & {
        rebookContext?: { userId: string; barberId: string; serviceIds: string[] };
    };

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
            if (reservation.transaction?.items.some((i) => i.productId)) {
                return { error: "Rachunek zawiera sprzedaż kosmetyków sprzed wyłączenia magazynu. Skoryguj go zwrotem w Transakcjach." };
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
                    rebookRequested: input.rebook ?? null,
                },
                reason: "Finalizacja rachunku wizyty",
            });

            return {
                success: true,
                transactionNumber,
                totalAmount: finalTotalAmount,
                rebookContext: {
                    userId: reservation.userId,
                    barberId: reservation.barberId,
                    serviceIds: Array.from(new Set(reservation.services.map((s) => s.serviceId))),
                },
            };
        });
    } catch (error) {
        console.error("Błąd podczas finalizacji rachunku wizyty:", error);
        return { error: "Wystąpił nieoczekiwany błąd podczas rozliczania wizyty." };
    }

    const { rebookContext, ...result } = checkout;

    revalidatePath("/admin/calendar");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/reports");
    revalidatePath("/profile/appointments");
    revalidatePath("/staff/my-chair");

    if (result.success && input.rebook && rebookContext) {
        const next = await createManualAppointment({
            date: input.rebook.date,
            time: input.rebook.time,
            barberId: rebookContext.barberId,
            serviceIds: rebookContext.serviceIds,
            customerType: "existing",
            existingUserId: rebookContext.userId,
            paymentMethod: "ON_SITE",
            isPaid: false,
            source: "DESK",
            internalNotes: "Rebooking przy kasie",
        });

        result.rebook =
            "success" in next && next.success && next.reservationId
                ? { success: true, reservationId: next.reservationId, date: input.rebook.date, time: input.rebook.time }
                : { success: false, error: ("error" in next && next.error) || "Nie udało się umówić kolejnej wizyty." };
    }

    return result;
}

export interface RebookOptionsResult {
    barberName: string;
    preferredTime: string;
    durationMinutes: number;
    weeks: RebookWeek[];
}

/**
 * Propozycje kolejnej wizyty: +3/+4/+5 tygodni u tego samego barbera z tymi samymi usługami,
 * każdy tydzień z dniami pon–nd i wolnymi godzinami. Dostępność wczytywana raz na 3 tygodnie,
 * długość z cennika barbera z jednym buforem, jak przy zapisie wizyty.
 */
export async function getRebookOptionsAction(reservationId: string): Promise<{ data?: RebookOptionsResult; error?: string }> {
    await assertPermission("MANAGE_APPOINTMENTS");

    const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        select: { startTime: true, barberId: true, barber: { select: { name: true } }, services: { select: { serviceId: true } } },
    });
    if (!reservation) return { error: "Nie znaleziono rezerwacji." };

    const serviceIds = Array.from(new Set(reservation.services.map((s) => s.serviceId)));
    const services = await prisma.service.findMany({
        where: { id: { in: serviceIds }, isActive: true },
        select: {
            id: true,
            duration: true,
            bufferTime: true,
            barbers: { select: { id: true } },
            barberOverrides: { where: { barberId: reservation.barberId }, select: { barberId: true, customDuration: true, customBuffer: true } },
        },
    });
    if (services.length === 0) return { error: "Usługi z tej wizyty nie są już dostępne w cenniku." };

    const durationMinutes = blockMinutesFor(services, reservation.barberId);
    const preferredMinute = getMinutesFromDate(reservation.startTime);
    const baseDay = toWarsawDayKey(reservation.startTime);
    const dateKeys = REBOOK_WEEKS.flatMap((w) => rebookWeekDays(baseDay, w));

    const availability = await getRangeAvailability({
        barberIds: [reservation.barberId],
        dateKeys,
        durationFor: () => durationMinutes,
        excludeReservationId: reservationId,
    });
    const perDay = availability.get(reservation.barberId);

    return {
        data: {
            barberName: reservation.barber.name,
            preferredTime: minutesToTimeString(preferredMinute),
            durationMinutes,
            weeks: buildRebookWeeks({ baseDay, preferredMinute, weeks: REBOOK_WEEKS, dayAvailability: (d) => perDay?.get(d) }),
        },
    };
}
