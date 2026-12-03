"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { toWarsawDayKey } from "@/lib/db/locks";
import { reservationsWhere, resolveReservationsFilter, type ReservationsFilter, type ResolvedReservationsFilter } from "@/lib/admin/reservations-query";
import type { CalendarAppointmentItem } from "@/app/admin/calendar/actions";
import type { ServiceCategory } from "@prisma/client";
import { distinctCategories } from "@/lib/services/category";

export interface ReservationRow {
    id: string;
    startTime: string;
    endTime: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    totalPrice: number;
    clientId: string;
    clientName: string;
    clientPhone: string;
    clientAvatarUrl: string | null;
    barberId: string;
    barberName: string;
    barberImageUrl: string | null;
    services: string;
    serviceCategories: ServiceCategory[];
    createdAt: string;
}

export interface ReservationsPage {
    rows: ReservationRow[];
    totalCount: number;
    filter: ResolvedReservationsFilter;
}

const PAGE_MAX = 200;

/** Strona rejestru rezerwacji dla podanych filtrów (zakres dat, status, płatność, barber, wyszukiwanie) z łączną liczbą wyników. */
export async function listReservationsAction(input: ReservationsFilter & { offset?: number; limit?: number }): Promise<ReservationsPage> {
    await assertPermission("VIEW_SALON_CALENDAR");
    const filter = resolveReservationsFilter(input, toWarsawDayKey(new Date()));
    const where = reservationsWhere(filter);
    const take = Math.min(Math.max(input.limit ?? 100, 1), PAGE_MAX);
    const skip = Math.max(input.offset ?? 0, 0);

    const [rows, totalCount] = await Promise.all([
        prisma.reservation.findMany({
            where,
            select: {
                id: true,
                startTime: true,
                endTime: true,
                status: true,
                paymentStatus: true,
                paymentMethod: true,
                totalPrice: true,
                createdAt: true,
                user: { select: { id: true, fullName: true, phonePrefix: true, phoneBody: true, avatarUrl: true } },
                barber: { select: { id: true, name: true, imageUrl: true } },
                services: { select: { service: { select: { name: true, category: true } } } },
            },
            orderBy: { startTime: "desc" },
            skip,
            take,
        }),
        prisma.reservation.count({ where }),
    ]);

    return {
        filter,
        totalCount,
        rows: rows.map((r) => ({
            id: r.id,
            startTime: r.startTime.toISOString(),
            endTime: r.endTime.toISOString(),
            status: r.status,
            paymentStatus: r.paymentStatus,
            paymentMethod: r.paymentMethod,
            totalPrice: Number(r.totalPrice),
            clientId: r.user.id,
            clientName: r.user.fullName || "Klient salonu",
            clientPhone: r.user.phoneBody ? `${r.user.phonePrefix || "+48"} ${r.user.phoneBody}` : "",
            clientAvatarUrl: r.user.avatarUrl,
            barberId: r.barber.id,
            barberName: r.barber.name,
            barberImageUrl: r.barber.imageUrl,
            services: r.services.map((s) => s.service.name).join(", "),
            serviceCategories: distinctCategories(r.services.map((s) => s.service.category)),
            createdAt: r.createdAt.toISOString(),
        })),
    };
}

/** Pełny rekord w formacie kalendarza — ten sam AppointmentSheet co w /admin/calendar. */
export async function getReservationSheetItemAction(reservationId: string): Promise<CalendarAppointmentItem | null> {
    await assertPermission("VIEW_SALON_CALENDAR");
    const r = await prisma.reservation.findUnique({
        where: { id: reservationId },
        include: {
            user: {
                select: {
                    id: true,
                    fullName: true,
                    email: true,
                    phonePrefix: true,
                    phoneBody: true,
                    avatarUrl: true,
                    noShowCount: true,
                    isBlocked: true,
                    isGuest: true,
                    subscriptions: { where: { status: "ACTIVE", expiresAt: { gt: new Date() } }, select: { id: true }, take: 1 },
                },
            },
            barber: { select: { id: true, name: true, role: true, imageUrl: true, breakStartMinute: true, breakEndMinute: true } },
            services: { include: { service: { select: { name: true, imageUrl: true } } } },
        },
    });
    if (!r) return null;
    return {
        id: r.id,
        startTime: r.startTime.toISOString(),
        endTime: r.endTime.toISOString(),
        status: r.status,
        totalPrice: Number(r.totalPrice),
        paymentMethod: r.paymentMethod,
        paymentStatus: r.paymentStatus,
        internalNotes: r.internalNotes,
        cancellationReason: r.cancellationReason,
        user: {
            id: r.user.id,
            fullName: r.user.fullName || "Klient Salonu",
            email: r.user.email,
            phone: `${r.user.phonePrefix || "+48"} ${r.user.phoneBody || ""}`.trim(),
            avatarUrl: r.user.avatarUrl,
            noShowCount: r.user.noShowCount,
            isBlocked: r.user.isBlocked,
            isVip: r.user.subscriptions.length > 0,
            isGuest: r.user.isGuest,
        },
        barber: { ...r.barber, role: r.barber.role || "Barber" },
        services: r.services.map((s) => ({ name: s.service.name, duration: s.duration, price: Number(s.priceAtBooking), imageUrl: s.service.imageUrl })),
    };
}
