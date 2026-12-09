import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { toWarsawDayKey, withBarberDayLock } from "@/lib/db/locks";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { directMessageEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";

export const RUNNING_LATE_ALLOWED_MINUTES = [5, 10, 15, 20, 30] as const;
export type RunningLateMinutes = (typeof RUNNING_LATE_ALLOWED_MINUTES)[number];

export interface RunningLateShift {
    reservationId: string;
    clientName: string;
    oldTime: string;
    newTime: string;
    notified: "EMAIL" | "APP" | "NONE";
}

export interface RunningLateResult {
    barberName: string;
    minutes: number;
    extendedInProgressId: string | null;
    shifted: RunningLateShift[];
    overflowAfterWorkEnd: string[];
}

export interface RunningLatePlanShift {
    reservationId: string;
    userId: string;
    clientName: string;
    oldTime: string;
    newTime: string;
    emailEligible: boolean;
    overflowsWorkEnd: boolean;
}

export interface RunningLatePlan {
    minutes: number;
    extendedInProgressId: string | null;
    shifts: RunningLatePlanShift[];
    overflowAfterWorkEnd: string[];
    emailCount: number;
}

type PlanInput = {
    minutes: number;
    today: string;
    inProgress: { id: string } | null;
    upcoming: {
        id: string;
        startTime: Date;
        endTime: Date;
        userId: string;
        user: { fullName: string | null; email: string | null };
    }[];
    schedules: { dayOfWeek: number; isWorking: boolean; endMinute: number }[];
};

/**
 * Plan przesunięcia (czysta funkcja): wspólna dla podglądu („Przesunie 3 wizyty, powiadomi 2 klientów”)
 * i dla zapisu – podgląd i wykonanie liczą dokładnie to samo.
 */
export function computeRunningLatePlan(input: PlanInput): RunningLatePlan {
    const { minutes, today, inProgress, upcoming, schedules } = input;
    const shiftMs = minutes * 60_000;
    const [y, m, d] = today.split("-").map(Number);
    const jsDay = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
    const schedule = schedules.find((s) => s.dayOfWeek === (jsDay === 0 ? 7 : jsDay));
    const workEnd = schedule?.isWorking ? schedule.endMinute : 1080;

    const shifts: RunningLatePlanShift[] = upcoming.map((r) => {
        const newStart = new Date(r.startTime.getTime() + shiftMs);
        const overflowsWorkEnd = getMinutesFromDate(new Date(r.endTime.getTime() + shiftMs)) > workEnd;
        return {
            reservationId: r.id,
            userId: r.userId,
            clientName: r.user.fullName || "Klient",
            oldTime: minutesToTimeString(getMinutesFromDate(r.startTime)),
            newTime: minutesToTimeString(getMinutesFromDate(newStart)),
            emailEligible: Boolean(r.user.email),
            overflowsWorkEnd,
        };
    });
    return {
        minutes,
        extendedInProgressId: inProgress?.id ?? null,
        shifts,
        overflowAfterWorkEnd: shifts.filter((x) => x.overflowsWorkEnd).map((x) => x.reservationId),
        emailCount: shifts.filter((x) => x.emailEligible).length,
    };
}

function assertAllowedMinutes(minutes: number) {
    if (!RUNNING_LATE_ALLOWED_MINUTES.includes(minutes as RunningLateMinutes)) {
        throw new Error("Nieprawidłowa wartość opóźnienia.");
    }
}

/** Zapytania wejściowe planu – te same dla podglądu (bez blokady) i zapisu (pod blokadą barber-day). */
async function loadPlanInput(client: Prisma.TransactionClient | typeof prisma, barberId: string, now: Date) {
    const today = toWarsawDayKey(now);
    const dayEnd = new Date(parseWarsawTimeToUTC(today, "23:59").getTime() + 60_000);
    const [barber, inProgress, upcoming] = await Promise.all([
        client.barber.findUnique({ where: { id: barberId }, select: { id: true, name: true, schedules: true } }),
        client.reservation.findFirst({
            where: { barberId, status: "IN_PROGRESS", startTime: { lt: dayEnd } },
            orderBy: { startTime: "desc" },
            select: { id: true, endTime: true },
        }),
        client.reservation.findMany({
            where: { barberId, status: "CONFIRMED", endTime: { gt: now }, startTime: { lt: dayEnd } },
            orderBy: { startTime: "asc" },
            select: {
                id: true,
                startTime: true,
                endTime: true,
                userId: true,
                user: { select: { fullName: true, email: true } },
            },
        }),
    ]);
    if (!barber) throw new Error("Nie znaleziono barbera.");
    return { today, barber, inProgress, upcoming };
}

/** Podgląd „Spóźniam się” bez zapisu i bez wysyłki (dry-run). */
export async function previewBarberDayDelay(params: { barberId: string; minutes: number; now?: Date }): Promise<RunningLatePlan & { barberName: string }> {
    assertAllowedMinutes(params.minutes);
    const now = params.now ?? new Date();
    const input = await loadPlanInput(prisma, params.barberId, now);
    const plan = computeRunningLatePlan({ minutes: params.minutes, today: input.today, inProgress: input.inProgress, upcoming: input.upcoming, schedules: input.barber.schedules });
    return { ...plan, barberName: input.barber.name };
}

/**
 * "Spóźnienie +N min": wydłuża wizytę w toku i przesuwa wszystkie dzisiejsze, jeszcze nierozpoczęte
 * wizyty barbera (CONFIRMED, niezakończone wg planu) o N minut, z zachowaniem kolejności.
 * Zapis pod kanoniczną blokadą barber-day; powiadomienia (e-mail + w aplikacji) dopiero po commicie.
 */
export async function shiftBarberDayForDelay(params: {
    barberId: string;
    minutes: number;
    actorUserId: string;
    source: "CALENDAR" | "MY_CHAIR";
}): Promise<RunningLateResult> {
    const { barberId, minutes, actorUserId, source } = params;
    assertAllowedMinutes(minutes);

    const now = new Date();
    const today = toWarsawDayKey(now);
    const shiftMs = minutes * 60_000;

    const outcome = await withBarberDayLock(barberId, today, async (tx) => {
        const input = await loadPlanInput(tx, barberId, now);
        const plan = computeRunningLatePlan({ minutes, today, inProgress: input.inProgress, upcoming: input.upcoming, schedules: input.barber.schedules });

        if (!input.inProgress && input.upcoming.length === 0) {
            return { barberName: input.barber.name, plan, moved: input.upcoming };
        }

        if (input.inProgress) {
            await tx.reservation.update({
                where: { id: input.inProgress.id },
                data: { endTime: new Date(input.inProgress.endTime.getTime() + shiftMs) },
            });
        }

        for (const r of [...input.upcoming].reverse()) {
            await tx.reservation.update({
                where: { id: r.id },
                data: {
                    startTime: new Date(r.startTime.getTime() + shiftMs),
                    endTime: new Date(r.endTime.getTime() + shiftMs),
                },
            });
        }

        await recordAuditLog({
            tx,
            userId: actorUserId,
            action: "BARBER_RUNNING_LATE",
            entity: "Barber",
            entityId: barberId,
            newValues: {
                minutes,
                source,
                extendedInProgressId: input.inProgress?.id ?? null,
                shiftedReservationIds: input.upcoming.map((r) => r.id),
            },
            reason: `Spóźnienie +${minutes} min (${input.barber.name})`,
        });

        return { barberName: input.barber.name, plan, moved: input.upcoming };
    });

    const shifted: RunningLateShift[] = [];
    let salon: Awaited<ReturnType<typeof getPublicSalonProfile>> | undefined;
    const movedById = new Map(outcome.moved.map((r) => [r.id, r]));

    for (const step of outcome.plan.shifts) {
        const r = movedById.get(step.reservationId)!;
        const message = `Fresh Cut: przepraszamy, Twoja dzisiejsza wizyta u ${outcome.barberName} przesuwa się o ${minutes} min. Nowa godzina: ${step.newTime} (zamiast ${step.oldTime}).`;
        let notified: RunningLateShift["notified"] = "NONE";

        try {
            await prisma.notification.create({
                data: {
                    userId: r.userId,
                    type: "SCHEDULE_CHANGE",
                    title: `Wizyta przesunięta o ${minutes} min`,
                    message,
                    linkUrl: "/profile/appointments",
                },
            });
            notified = "APP";
        } catch (err) {
            console.error("Błąd powiadomienia w aplikacji (spóźnienie):", err);
        }

        if (step.emailEligible && r.user.email) {
            try {
                salon ??= await getPublicSalonProfile().catch(() => null);
                const title = `Wizyta przesunięta o ${minutes} min`;
                const mail = await sendEmail({
                    to: r.user.email,
                    subject: title,
                    replyTo: salon?.email || undefined,
                    text: message,
                    html: directMessageEmailHtml({ heading: title, body: message, salon }),
                });
                if (mail.success) notified = "EMAIL";
            } catch (err) {
                console.error("Błąd wysyłki e-mail (spóźnienie):", err);
            }
        }

        shifted.push({ reservationId: step.reservationId, clientName: step.clientName, oldTime: step.oldTime, newTime: step.newTime, notified });
    }

    return {
        barberName: outcome.barberName,
        minutes,
        extendedInProgressId: outcome.plan.extendedInProgressId,
        shifted,
        overflowAfterWorkEnd: outcome.plan.overflowAfterWorkEnd,
    };
}
