"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { checkoutAccessFor } from "@/lib/staff/chair-policy";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { toWarsawDayKey, withBarberDayLock } from "@/lib/db/locks";
import { getActiveServicePromotions } from "@/lib/promotions";
import { quoteBooking, validateAddonSelection } from "@/lib/pricing/booking-quote";
import { getActiveReservationBlockCondition } from "@/lib/reservations/pending-expiration";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { planServiceChange, type ServiceChangePlan } from "@/lib/reservations/service-change";
import { notifyUser } from "@/lib/notifications/notify-user";

export interface ServiceChangePreview {
    services: { id: string; name: string; duration: number; price: number }[];
    totalPrice: number;
    priceDelta: number;
    toCollect: number;
    prepaidOnline: number;
    oldEndTime: string;
    newEndTime: string;
    conflict: { clientName: string; time: string } | null;
    overrun: string | null;
}

type Loaded = {
    plan: ServiceChangePlan;
    preview: ServiceChangePreview;
    reservation: { id: string; barberId: string; userId: string; startTime: Date; endTime: Date };
    newEnd: Date;
};

const EDITABLE = ["CONFIRMED", "IN_PROGRESS"] as const;

async function load(db: Prisma.TransactionClient | typeof prisma, reservationId: string, serviceIds: string[]): Promise<{ error: string } | Loaded> {
    const actor = await assertStaffOrAdmin();
    const reservation = await db.reservation.findUnique({
        where: { id: reservationId },
        select: {
            id: true,
            status: true,
            userId: true,
            barberId: true,
            startTime: true,
            endTime: true,
            services: { select: { id: true, serviceId: true, priceAtBooking: true, duration: true, bufferTime: true } },
            transaction: { select: { paymentMethod: true, totalAmount: true, _count: { select: { refunds: true } } } },
        },
    });
    if (!reservation) return { error: "Nie znaleziono wizyty." };
    const access = checkoutAccessFor(actor, reservation.barberId);
    if (!access.allowed) return { error: "Możesz zmieniać usługi tylko we własnych wizytach." };
    if (!(EDITABLE as readonly string[]).includes(reservation.status)) return { error: "Usługi można zmienić tylko w wizycie potwierdzonej albo trwającej." };

    const prepaidOnline = reservation.transaction?.paymentMethod === "ONLINE" ? Number(reservation.transaction.totalAmount) : 0;
    if (reservation.transaction && reservation.transaction.paymentMethod !== "ONLINE") {
        return { error: "Wizyta jest już rozliczona w kasie. Zmianę skoryguj zwrotem w Transakcjach." };
    }
    if ((reservation.transaction?._count.refunds ?? 0) > 0) return { error: "Do płatności tej wizyty wystawiono zwrot – zmiana usług jest zablokowana." };

    const ids = [...new Set(serviceIds)].filter((id) => typeof id === "string" && id.length > 0).slice(0, 11);
    const services = await db.service.findMany({
        where: { id: { in: ids } },
        include: {
            barberOverrides: { where: { barberId: reservation.barberId }, take: 1 },
            barbers: { select: { id: true } },
            addonFor: { select: { id: true } },
        },
    });
    const keptIds = new Set(reservation.services.map((s) => s.serviceId));
    for (const s of services) {
        if (keptIds.has(s.id)) continue;
        if (!s.isActive) return { error: `„${s.name}” nie jest już w ofercie.` };
        if (s.barbers.length > 0 && !s.barbers.some((b) => b.id === reservation.barberId)) return { error: `Barber tej wizyty nie wykonuje usługi „${s.name}”.` };
    }
    const addonError = validateAddonSelection(services);
    if (addonError) return { error: addonError };

    const newOnes = services.filter((s) => !keptIds.has(s.id));
    const quote = newOnes.length
        ? quoteBooking({
              services: newOnes.map((s) => ({ ...s, override: s.barberOverrides[0] ?? null })),
              promotions: await getActiveServicePromotions({ includeUpcoming: true }),
              startTime: reservation.startTime,
          })
        : null;

    const plan = planServiceChange({
        current: reservation.services.map((l) => ({ id: l.id, serviceId: l.serviceId, priceAtBooking: Number(l.priceAtBooking), duration: l.duration, bufferTime: l.bufferTime })),
        newServiceIds: ids,
        quotedNew: quote?.lines ?? [],
        prepaidOnline,
    });
    if ("error" in plan) return plan;

    const newEnd = new Date(reservation.startTime.getTime() + plan.blockMinutes * 60_000);
    const dateStr = toWarsawDayKey(reservation.startTime);

    const [other, schedule, blocked] = await Promise.all([
        db.reservation.findFirst({
            where: {
                id: { not: reservation.id },
                barberId: reservation.barberId,
                ...getActiveReservationBlockCondition(),
                startTime: { lt: newEnd },
                endTime: { gt: reservation.startTime },
            },
            orderBy: { startTime: "asc" },
            select: { startTime: true, user: { select: { fullName: true } } },
        }),
        getBarberDailySchedule(reservation.barberId, dateStr),
        getBlockedRangesForTarget({ dateStr, dayOfWeek: isoDayOfWeekFromKey(dateStr), barberId: reservation.barberId }),
    ]);

    const startMin = getMinutesFromDate(reservation.startTime);
    const endMin = toWarsawDayKey(newEnd) > dateStr ? 1440 : getMinutesFromDate(newEnd);
    const oldEndMin = getMinutesFromDate(reservation.endTime);
    const from = Math.max(startMin, oldEndMin);
    const hits = (s: number, e: number) => from < e && endMin > s && endMin > oldEndMin;
    let overrun: string | null = null;
    if (schedule.workHours && endMin > schedule.workHours.endMinute && endMin > oldEndMin) {
        overrun = `Wizyta skończy się o ${minutesToTimeString(endMin)}, po godzinach pracy (do ${minutesToTimeString(schedule.workHours.endMinute)}).`;
    } else if (schedule.breaks.some((b) => hits(b.startMinute, b.endMinute))) {
        overrun = "Wizyta wejdzie na przerwę barbera.";
    } else if (blocked.blockedRanges.some((b) => hits(b.startMinute, b.endMinute))) {
        overrun = "Wizyta wejdzie na zablokowany czas.";
    }

    const names = new Map(services.map((s) => [s.id, s.name]));
    const kept = reservation.services.filter((l) => plan.keepLineIds.includes(l.id));
    return {
        plan,
        reservation: { id: reservation.id, barberId: reservation.barberId, userId: reservation.userId, startTime: reservation.startTime, endTime: reservation.endTime },
        newEnd,
        preview: {
            services: [
                ...kept.map((l) => ({ id: l.serviceId, name: names.get(l.serviceId) ?? "Usługa", duration: l.duration, price: Number(l.priceAtBooking) })),
                ...plan.addLines.map((l) => ({ id: l.serviceId, name: l.name, duration: l.duration, price: l.finalPrice })),
            ],
            totalPrice: plan.totalPrice,
            priceDelta: plan.priceDelta,
            toCollect: plan.toCollect,
            prepaidOnline,
            oldEndTime: minutesToTimeString(oldEndMin),
            newEndTime: minutesToTimeString(endMin % 1440),
            conflict: other ? { clientName: other.user.fullName || "Klient", time: minutesToTimeString(getMinutesFromDate(other.startTime)) } : null,
            overrun,
        },
    };
}

/** Podgląd zmiany (bez zapisu): nowy koniec, cena, dopłata, kolizje. */
export async function previewServiceChangeAction(reservationId: string, serviceIds: string[]): Promise<{ error?: string; preview?: ServiceChangePreview }> {
    const res = await load(prisma, reservationId, serviceIds);
    return "error" in res ? { error: res.error } : { preview: res.preview };
}

/** Zapis zmiany usług pod blokadą dnia barbera (ta sama co przy rezerwacjach). */
export async function changeReservationServicesAction(
    reservationId: string,
    serviceIds: string[],
    options: { confirmOverrun?: boolean } = {}
): Promise<{ error?: string; code?: "CONFLICT" | "OVERRUN"; success?: boolean; preview?: ServiceChangePreview }> {
    const actor = await assertStaffOrAdmin();
    const head = await prisma.reservation.findUnique({ where: { id: reservationId }, select: { barberId: true, startTime: true } });
    if (!head) return { error: "Nie znaleziono wizyty." };

    const result = await withBarberDayLock(head.barberId, head.startTime, async (tx) => {
        const res = await load(tx, reservationId, serviceIds);
        if ("error" in res) return { error: res.error };
        const { plan, preview, reservation, newEnd } = res;
        if (preview.conflict) {
            return { code: "CONFLICT" as const, error: `Nowa długość wizyty koliduje z wizytą ${preview.conflict.clientName} o ${preview.conflict.time}. Najpierw przełóż tamtą wizytę.`, preview };
        }
        if (preview.overrun && !options.confirmOverrun) return { code: "OVERRUN" as const, error: preview.overrun, preview };

        if (plan.removeLineIds.length) await tx.reservationService.deleteMany({ where: { id: { in: plan.removeLineIds }, reservationId } });
        if (plan.addLines.length) {
            await tx.reservationService.createMany({
                data: plan.addLines.map((l) => ({
                    reservationId,
                    serviceId: l.serviceId,
                    priceAtBooking: l.finalPrice,
                    listPrice: l.listPrice,
                    discountAmount: l.discountAmount,
                    promotionId: l.promotionId,
                    duration: l.duration,
                    bufferTime: l.bufferTime,
                })),
            });
        }
        await tx.reservation.update({ where: { id: reservationId }, data: { endTime: newEnd, totalPrice: plan.totalPrice } });
        await recordAuditLog({
            tx,
            userId: actor.id,
            action: "RESERVATION_SERVICES_CHANGED",
            entity: "Reservation",
            entityId: reservationId,
            oldValues: { endTime: reservation.endTime.toISOString() },
            newValues: {
                endTime: newEnd.toISOString(),
                totalPrice: plan.totalPrice,
                priceDelta: plan.priceDelta,
                toCollect: plan.toCollect,
                services: preview.services.map((s) => s.name),
                overrunConfirmed: Boolean(preview.overrun),
            },
        });
        return { success: true, preview };
    });

    if (result.success) {
        revalidatePath("/admin/calendar");
        revalidatePath("/staff/my-chair");
        revalidatePath("/profile/appointments");
        const r = await prisma.reservation.findUnique({ where: { id: reservationId }, select: { userId: true, totalPrice: true } });
        if (r && result.preview) {
            await notifyUser(r.userId, {
                title: "Zmieniono usługi w wizycie",
                message: `Usługi: ${result.preview.services.map((s) => s.name).join(", ")}. Kwota wizyty: ${Number(r.totalPrice).toFixed(2).replace(".", ",")} zł.`,
                type: "APPOINTMENT",
                linkUrl: "/profile/appointments",
            });
        }
    }
    return result;
}

export interface ServiceChangeOptions {
    reservationId: string;
    clientName: string;
    startTime: string;
    currentServiceIds: string[];
    services: { id: string; name: string; category: string; duration: number; price: number; isAddon: boolean }[];
}

/** Lista usług do wyboru (aktywne, wykonywane przez barbera wizyty; ceny i czasy z jego nadpisań). */
export async function getServiceChangeOptionsAction(reservationId: string): Promise<{ error?: string; options?: ServiceChangeOptions }> {
    const actor = await assertStaffOrAdmin();
    const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        select: { id: true, barberId: true, startTime: true, status: true, user: { select: { fullName: true } }, services: { select: { serviceId: true } } },
    });
    if (!reservation) return { error: "Nie znaleziono wizyty." };
    if (!checkoutAccessFor(actor, reservation.barberId).allowed) return { error: "Możesz zmieniać usługi tylko we własnych wizytach." };
    if (!(EDITABLE as readonly string[]).includes(reservation.status)) return { error: "Usługi można zmienić tylko w wizycie potwierdzonej albo trwającej." };

    const services = await prisma.service.findMany({
        where: { isActive: true, OR: [{ barbers: { none: {} } }, { barbers: { some: { id: reservation.barberId } } }] },
        select: {
            id: true,
            name: true,
            category: true,
            duration: true,
            price: true,
            isAddon: true,
            barberOverrides: { where: { barberId: reservation.barberId }, select: { customPrice: true, customDuration: true }, take: 1 },
        },
        orderBy: [{ category: "asc" }, { name: "asc" }],
    });
    return {
        options: {
            reservationId,
            clientName: reservation.user.fullName || "Klient",
            startTime: minutesToTimeString(getMinutesFromDate(reservation.startTime)),
            currentServiceIds: reservation.services.map((s) => s.serviceId),
            services: services.map((s) => ({
                id: s.id,
                name: s.name,
                category: String(s.category),
                duration: s.barberOverrides[0]?.customDuration ?? s.duration,
                price: Number(s.barberOverrides[0]?.customPrice ?? s.price),
                isAddon: s.isAddon,
            })),
        },
    };
}
