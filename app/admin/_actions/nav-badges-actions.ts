"use server";

import { prisma } from "@/lib/prisma";
import { getCurrentAuthUser } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/has-permission";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { toWarsawDayKey } from "@/lib/db/locks";
import {
    CASH_SHIFT_STALE_HOURS,
    formatMinutesToNext,
    type NavBadges,
} from "@/lib/admin/nav-badges";

const MY_CHAIR_COUNTDOWN_MINUTES = 60;

/**
 * Liczniki nawigacji panelu – jedno wywołanie, jedna paczka zapytań (`$transaction` z listą zapytań).
 * Każdy licznik liczony tylko wtedy, gdy użytkownik widzi odpowiadający mu widok.
 * „Mój Fotel” pokazuje odliczanie do następnego klienta dopiero na godzinę przed wizytą.
 */
export async function getNavBadgesAction(): Promise<NavBadges> {
    const user = await getCurrentAuthUser();
    if (!user || (user.role !== "ADMIN" && user.role !== "STAFF")) {
        return {};
    }

    const now = new Date();
    const today = toWarsawDayKey(now);
    const dayStart = parseWarsawTimeToUTC(today, "00:00");
    const dayEnd = new Date(parseWarsawTimeToUTC(today, "23:59").getTime() + 60_000);

    const can = {
        calendar: hasPermission(user, "VIEW_SALON_CALENDAR"),
        communications: hasPermission(user, "MANAGE_COMMUNICATIONS"),
        finances: hasPermission(user, "VIEW_FINANCES"),
    };
    const barberId = user.barber?.id ?? null;

    const [
        unsettledCount,
        nextForBarber,
        unreadInquiries,
        pendingReviews,
        lastClose,
        pendingPortfolio,
    ] = await prisma.$transaction([
        prisma.reservation.count({
            where: can.calendar
                ? {
                      startTime: { gte: dayStart, lt: dayEnd },
                      endTime: { lte: now },
                      status: { in: ["CONFIRMED", "IN_PROGRESS"] },
                  }
                : { id: "__none__" },
        }),
        prisma.reservation.findFirst({
            where: barberId
                ? {
                      barberId,
                      status: "CONFIRMED",
                      startTime: { gte: now, lt: dayEnd },
                  }
                : { id: "__none__" },
            orderBy: { startTime: "asc" },
            select: { startTime: true },
        }),
        prisma.contactInquiry.count({
            where: can.communications ? { status: "NEW" } : { id: "__none__" },
        }),
        prisma.review.count({
            where: can.communications ? { isApproved: false } : { id: "__none__" },
        }),
        prisma.cashShiftClose.findFirst({
            where: can.finances ? {} : { id: "__none__" },
            orderBy: { closedAt: "desc" },
            select: { closedAt: true },
        }),
        prisma.portfolioItem.count({
            where: can.communications ? { status: "DRAFT" } : { id: "__none__" },
        }),
    ]);

    const badges: NavBadges = {};

    if (can.calendar && unsettledCount > 0) {
        badges.calendarUnsettled = { kind: "count", value: unsettledCount };
    }

    if (nextForBarber) {
        const minutes = (nextForBarber.startTime.getTime() - now.getTime()) / 60_000;
        if (minutes <= MY_CHAIR_COUNTDOWN_MINUTES) {
            badges.myChairNext = { kind: "text", value: formatMinutesToNext(minutes), tone: minutes <= 15 ? "success" : "primary" };
        }
    }

    if (can.communications && unreadInquiries > 0) {
        badges.unreadInquiries = { kind: "count", value: unreadInquiries };
    }
    if (can.communications && pendingReviews > 0) {
        badges.pendingReviews = { kind: "count", value: pendingReviews };
    }
    if (can.communications && pendingPortfolio > 0) {
        badges.pendingPortfolio = { kind: "count", value: pendingPortfolio };
    }

    if (can.finances) {
        const shiftStart = lastClose?.closedAt ?? dayStart;
        const openHours = (now.getTime() - shiftStart.getTime()) / 3_600_000;
        if (openHours > CASH_SHIFT_STALE_HOURS) {
            const cashSinceOpen = await prisma.transactionPayment.count({
                where: {
                    method: "CASH",
                    transaction: { paymentMethod: "ON_SITE", createdAt: { gt: shiftStart } },
                },
            });
            if (cashSinceOpen > 0) {
                badges.cashShiftStale = {
                    kind: "dot",
                    title: `Zmiana kasowa otwarta od ${Math.floor(openHours)} h – zamknij kasę`,
                };
            }
        }
    }

    return badges;
}
