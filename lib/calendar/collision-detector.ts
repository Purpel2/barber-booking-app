import { prisma } from "@/lib/prisma";
import type { BlockScope, Prisma } from "@prisma/client";
import { buildUtcDateFromLocal } from "@/lib/time-utils";
import { addDays, format } from "date-fns";

export interface BlockCollisionInput {
    id?: string;
    title?: string;
    scope: BlockScope;
    barberIds?: string[];
    startDate?: string | null;
    endDate?: string | null;
    startMinute?: number;
    endMinute?: number;
    isAllDay?: boolean;
    daysOfWeek?: number[];
    dayOfWeek?: number | null;
}

export interface CollidingReservationItem {
    id: string;
    clientName: string;
    clientPhone: string;
    clientEmail: string;
    barberName: string;
    barberId: string;
    serviceNames: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    chairName?: string | null;
}

export interface BlockCollisionResult {
    hasCollisions: boolean;
    collisionsCount: number;
    collidingReservations: CollidingReservationItem[];
}

/**
 * Wykrywa kolizje pomiędzy projektowaną lub edytowaną blokadą TimeSlotBlock
 * a istniejącymi potwierdzonymi wizytami klientów (CONFIRMED, PENDING_PAYMENT, IN_PROGRESS).
 */
export async function detectBlockCollisions(input: BlockCollisionInput): Promise<BlockCollisionResult> {
    const datesToCheck: string[] = [];
    const today = new Date();

    if (input.startDate) {
        const start = new Date(input.startDate);
        const end = input.endDate ? new Date(input.endDate) : start;
        let curr = start;
        let safetyCounter = 0;

        while (curr <= end && safetyCounter < 90) {
            const dateStr = format(curr, "yyyy-MM-dd");
            const jsDay = curr.getDay();
            const dOfWeek = jsDay === 0 ? 7 : jsDay;

            if (input.daysOfWeek && input.daysOfWeek.length > 0) {
                if (input.daysOfWeek.includes(dOfWeek)) {
                    datesToCheck.push(dateStr);
                }
            } else if (input.dayOfWeek) {
                if (input.dayOfWeek === dOfWeek) {
                    datesToCheck.push(dateStr);
                }
            } else {
                datesToCheck.push(dateStr);
            }

            curr = addDays(curr, 1);
            safetyCounter++;
        }
    } else {
        for (let i = 0; i < 30; i++) {
            const curr = addDays(today, i);
            const dateStr = format(curr, "yyyy-MM-dd");
            const jsDay = curr.getDay();
            const dOfWeek = jsDay === 0 ? 7 : jsDay;

            if (input.daysOfWeek && input.daysOfWeek.length > 0) {
                if (input.daysOfWeek.includes(dOfWeek)) {
                    datesToCheck.push(dateStr);
                }
            } else if (input.dayOfWeek) {
                if (input.dayOfWeek === dOfWeek) {
                    datesToCheck.push(dateStr);
                }
            }
        }
    }

    if (datesToCheck.length === 0) {
        return { hasCollisions: false, collisionsCount: 0, collidingReservations: [] };
    }

    const startMin = input.isAllDay ? 0 : (input.startMinute ?? 0);
    const endMin = input.isAllDay ? 1440 : (input.endMinute ?? 1440);

    const collidingMap = new Map<string, CollidingReservationItem>();

    for (const dateStr of datesToCheck) {
        const blockStartUtc = buildUtcDateFromLocal(dateStr, startMin);
        const blockEndUtc = buildUtcDateFromLocal(dateStr, endMin);

        const where: Prisma.ReservationWhereInput = {
            status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] },
            startTime: { lt: blockEndUtc },
            endTime: { gt: blockStartUtc },
        };

        if (input.scope === "BARBER") {
            const barberIds = input.barberIds || [];
            if (barberIds.length > 0) {
                where.barberId = { in: barberIds };
            }
        }

        const reservations = await prisma.reservation.findMany({
            where,
            include: {
                user: { select: { fullName: true, phonePrefix: true, phoneBody: true, email: true } },
                barber: { select: { id: true, name: true } },
                chair: { select: { name: true, number: true } },
                services: { include: { service: { select: { name: true } } } },
            },
        });

        for (const res of reservations) {
            if (!collidingMap.has(res.id)) {
                const phone = res.user?.phoneBody
                    ? `${res.user.phonePrefix || "+48"} ${res.user.phoneBody}`
                    : "Brak telefonu";
                const serviceNames = res.services.map((s) => s.service.name).join(", ");

                collidingMap.set(res.id, {
                    id: res.id,
                    clientName: res.user?.fullName || "Klient Salonu",
                    clientPhone: phone,
                    clientEmail: res.user?.email || "Brak e-mail",
                    barberName: res.barber.name,
                    barberId: res.barber.id,
                    serviceNames: serviceNames || "Usługa",
                    startTime: res.startTime.toISOString(),
                    endTime: res.endTime.toISOString(),
                    totalPrice: Number(res.totalPrice),
                    chairName: res.chair ? `${res.chair.name} (#${res.chair.number})` : null,
                });
            }
        }
    }

    const collidingReservations = Array.from(collidingMap.values()).sort((a, b) =>
        a.startTime.localeCompare(b.startTime)
    );

    return {
        hasCollisions: collidingReservations.length > 0,
        collisionsCount: collidingReservations.length,
        collidingReservations,
    };
}
