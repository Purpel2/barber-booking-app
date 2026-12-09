"use server";

import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin, type CurrentUserWithStaff } from "@/lib/auth/permissions";
import { getBarberDailySchedule, type BarberDailyScheduleResult } from "@/lib/staff/schedules";
import { buildUtcDateFromLocal, getMinutesFromDate } from "@/lib/time-utils";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { canPreviewOtherChairs, resolvePreviewBarber } from "@/lib/staff/preview-barber-server";
import { revalidatePath } from "next/cache";
import type { PosPaymentType, ReservationStatus } from "@prisma/client";
import { toWarsawDayKey, withBarberDayLock } from "@/lib/db/locks";
import { minutesToTimeString } from "@/lib/time-utils";
import { previewBarberDayDelay, shiftBarberDayForDelay, type RunningLatePlan, type RunningLateResult } from "@/lib/calendar/running-late";
import { recordNoShowIncident, revertNoShowIncident, NO_SHOW_UNDO_WINDOW_MS } from "@/lib/reservations/no-show";
import { chairAccessFor, checkoutAccessFor, noShowAccessFor } from "@/lib/staff/chair-policy";
import { generateTransactionNumber, paymentLinesCreateInput } from "@/lib/finance/ledger";
import { notifyAdmins } from "@/lib/finance/staff-alerts";
import { warsawVisitLabel } from "@/lib/notifications/notify-user";
import { loadBarberCommissionSummary } from "@/lib/finance/commission-ledger";
import { warsawDayBounds } from "@/lib/admin/warsaw-range";
import type { ClientCutProfileView } from "@/lib/clients/cut-profile";

function safeToNumber(val: unknown): number {
    if (typeof val === "number") return val;
    if (
        val &&
        typeof val === "object" &&
        "toNumber" in val &&
        typeof (val as { toNumber: () => number }).toNumber === "function"
    ) {
        return (val as { toNumber: () => number }).toNumber();
    }
    return Number(val) || 0;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HISTORY_PER_CLIENT = 5;
const QUICK_BREAK_MINUTES = 15;
const QUICK_BREAK_REASON = "Szybka przerwa z widoku Mój fotel";

export interface BarberChairAppointmentItem {
    id: string;
    status: ReservationStatus;
    startedAt?: string | null;
    startTime: string;
    endTime: string;
    startMinute: number;
    endMinute: number;
    timeRangeStr: string;
    totalPrice: number;
    paymentStatus: string;
    paymentMethod: string;
    internalNotes?: string | null;
    user: {
        id: string;
        fullName: string;
        phone: string;
        email: string | null;
        avatarUrl?: string | null;
        noShowCount: number;
        isGuest: boolean;
        technicalNotes: string | null;
    };
    history: ClientVisitHistoryItem[];
    previousVisitsCount: number;
    chair?: {
        id: string;
        name: string;
        number: number;
    } | null;
    services: {
        id: string;
        name: string;
        duration: number;
        price: number;
    }[];
    transaction?: {
        id: string;
        number: string;
        totalAmount: number;
        paymentType?: string | null;
    } | null;
}

export interface ClientVisitHistoryItem {
    reservationId: string;
    date: string;
    barberName: string;
    services: string[];
    notes: string | null;
}

export interface MyChairEarnings {
    services: number;
    tips: number;
    servicePercent: number;
    estimatedCommission: number;
    refundsDeducted: number;
    settledCount: number;
}

export interface MyChairData {
    barber: {
        id: string;
        name: string;
        role: string;
        imageUrl?: string | null;
        defaultChair?: {
            id: string;
            name: string;
            number: number;
        } | null;
    };
    availableBarbers: {
        id: string;
        name: string;
        role?: string | null;
    }[];
    isAdminView: boolean;
    selectedDate: string;
    dailySchedule: BarberDailyScheduleResult;
    appointments: BarberChairAppointmentItem[];
    metrics: {
        totalCount: number;
        completedCount: number;
        inProgressCount: number;
        upcomingCount: number;
        turnoverTotal: number;
    };
    earnings: MyChairEarnings | null;
}

export interface ChairDayAppointment {
    id: string;
    status: ReservationStatus;
    startedAt: string | null;
    startTime: string;
    endTime: string;
    startMinute: number;
    endMinute: number;
    timeRangeStr: string;
    totalPrice: number;
    paymentStatus: string;
    paymentMethod: string;
    client: {
        id: string;
        fullName: string;
        avatarUrl?: string | null;
        noShowCount: number;
        isGuest: boolean;
    };
    chair?: { id: string; name: string; number: number } | null;
    services: { id: string; name: string; duration: number; price: number }[];
    transaction?: { id: string; number: string; totalAmount: number; paymentType?: string | null } | null;
}

export interface ChairDay {
    barber: MyChairData["barber"];
    availableBarbers: MyChairData["availableBarbers"];
    isAdminView: boolean;
    selectedDate: string;
    dailySchedule: BarberDailyScheduleResult;
    appointments: ChairDayAppointment[];
    activeReservationId: string | null;
    nextReservationId: string | null;
    metrics: MyChairData["metrics"];
    earnings: MyChairEarnings | null;
    activeBreak: { blockId: string; startMinute: number; endMinute: number } | null;
    fetchedAt: string;
    canOperate: boolean;
    todayKey: string;
}

export interface ChairClientDetails {
    reservationId: string;
    client: {
        id: string;
        fullName: string;
        phone: string;
        email: string | null;
        noShowCount: number;
        isGuest: boolean;
        technicalNotes: string | null;
    };
    internalNotes: string | null;
    history: ClientVisitHistoryItem[];
    previousVisitsCount: number;
    cutProfile: ClientCutProfileView | null;
}

type ChairContext = { user: CurrentUserWithStaff; barberId: string; isOwnChair: boolean; canSwitchBarber: boolean };

/**
 * Fotel, którego dotyczy widok: barber – własny; administrator i recepcja (pracownik bez profilu barbera
 * z MANAGE_APPOINTMENTS) – wskazany albo pierwszy aktywny (podgląd, bez zarobków cudzego fotela).
 */
async function resolveChairContext(barberId?: string): Promise<ChairContext | { error: string }> {
    const user = await assertStaffOrAdmin();
    const canSwitchBarber = canPreviewOtherChairs(user);
    let effectiveBarberId: string | null = null;

    if (canSwitchBarber && barberId) {
        effectiveBarberId = barberId;
    } else if (user.barber?.id) {
        effectiveBarberId = user.barber.id;
    } else if (canSwitchBarber) {
        effectiveBarberId = (await resolvePreviewBarber())?.id ?? null;
    }

    if (!effectiveBarberId) {
        return { error: "Brak przypisanego profilu barbera do Twojego konta. Skontaktuj się z administratorem salonu." };
    }
    return { user, barberId: effectiveBarberId, isOwnChair: user.role === "ADMIN" || user.barber?.id === effectiveBarberId, canSwitchBarber };
}

function warsawToday(): string {
    return toWarsawDayKey(new Date());
}

const pad2 = (n: number) => n.toString().padStart(2, "0");
const hhmm = (m: number) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;

/** Zarobki dnia z księgi – silnik i zapytanie Raportów (parytet co do grosza). */
async function loadDayEarnings(barberId: string, dayKey: string): Promise<MyChairEarnings> {
    const { start, end } = warsawDayBounds(dayKey);
    const summary = await loadBarberCommissionSummary(prisma, barberId, start, end);
    return {
        services: summary.serviceRevenue,
        tips: summary.tipsTotal,
        servicePercent: summary.rates.servicePercent,
        estimatedCommission: summary.totalPayout,
        refundsDeducted: summary.refundsDeducted,
        settledCount: summary.lines.filter((l) => l.type === "APPOINTMENT").length,
    };
}

async function loadChairDay(ctx: ChairContext, dayKey: string): Promise<{ success: true; data: ChairDay } | { success: false; error: string }> {
    const dayStartUtc = buildUtcDateFromLocal(dayKey, 0);
    const dayEndUtc = buildUtcDateFromLocal(dayKey, 1439);
    const isToday = dayKey === warsawToday();
    const nowMinute = getMinutesFromDate(new Date());

    const [barber, allActiveBarbers, dailySchedule, reservations, earnings, activeBreak] = await Promise.all([
        prisma.barber.findUnique({
            where: { id: ctx.barberId },
            select: {
                id: true,
                name: true,
                role: true,
                imageUrl: true,
                defaultChair: { select: { id: true, name: true, number: true } },
            },
        }),
        ctx.canSwitchBarber
            ? prisma.barber.findMany({ where: { isActive: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } })
            : Promise.resolve([]),
        getBarberDailySchedule(ctx.barberId, dayKey),
        prisma.reservation.findMany({
            where: { barberId: ctx.barberId, startTime: { lt: dayEndUtc }, endTime: { gt: dayStartUtc } },
            select: {
                id: true,
                status: true,
                startedAt: true,
                startTime: true,
                endTime: true,
                totalPrice: true,
                paymentStatus: true,
                paymentMethod: true,
                user: { select: { id: true, fullName: true, firstName: true, lastName: true, avatarUrl: true, noShowCount: true, isGuest: true } },
                chair: { select: { id: true, name: true, number: true } },
                services: { select: { service: { select: { id: true, name: true, duration: true, price: true } } } },
                transaction: { select: { id: true, number: true, totalAmount: true, paymentType: true } },
            },
            orderBy: { startTime: "asc" },
        }),
        ctx.isOwnChair ? loadDayEarnings(ctx.barberId, dayKey) : Promise.resolve(null),
        isToday
            ? prisma.timeSlotBlock.findFirst({
                  where: {
                      scope: "BARBER",
                      barberIds: { has: ctx.barberId },
                      startDate: dayKey,
                      isActive: true,
                      reason: QUICK_BREAK_REASON,
                      startMinute: { lte: nowMinute },
                      endMinute: { gt: nowMinute },
                  },
                  select: { id: true, startMinute: true, endMinute: true },
                  orderBy: { startMinute: "desc" },
              })
            : Promise.resolve(null),
    ]);

    if (!barber) return { success: false, error: "Nie znaleziono barbera w bazie danych." };

    let completedCount = 0;
    let inProgressCount = 0;
    let upcomingCount = 0;
    let turnoverTotal = 0;

    const appointments: ChairDayAppointment[] = reservations.map((r) => {
        const startMinute = getMinutesFromDate(new Date(r.startTime));
        const endMinute = getMinutesFromDate(new Date(r.endTime));
        const price = safeToNumber(r.totalPrice);
        if (r.status === "COMPLETED") {
            completedCount++;
            turnoverTotal += price;
        } else if (r.status === "IN_PROGRESS") {
            inProgressCount++;
            turnoverTotal += price;
        } else if (r.status === "CONFIRMED") {
            upcomingCount++;
        }
        return {
            id: r.id,
            status: r.status,
            startedAt: r.startedAt ? r.startedAt.toISOString() : null,
            startTime: r.startTime.toISOString(),
            endTime: r.endTime.toISOString(),
            startMinute,
            endMinute,
            timeRangeStr: `${hhmm(startMinute)} - ${hhmm(endMinute)}`,
            totalPrice: price,
            paymentStatus: r.paymentStatus,
            paymentMethod: r.paymentMethod,
            client: {
                id: r.user.id,
                fullName: r.user.fullName || `${r.user.firstName} ${r.user.lastName}`.trim(),
                avatarUrl: r.user.avatarUrl,
                noShowCount: r.user.noShowCount || 0,
                isGuest: Boolean(r.user.isGuest),
            },
            chair: r.chair || barber.defaultChair,
            services: r.services.map((s) => ({
                id: s.service.id,
                name: s.service.name,
                duration: s.service.duration,
                price: safeToNumber(s.service.price),
            })),
            transaction: r.transaction
                ? {
                      id: r.transaction.id,
                      number: r.transaction.number,
                      totalAmount: safeToNumber(r.transaction.totalAmount),
                      paymentType: r.transaction.paymentType,
                  }
                : null,
        };
    });

    return {
        success: true,
        data: {
            barber: {
                id: barber.id,
                name: barber.name,
                role: barber.role || "Barber",
                imageUrl: barber.imageUrl,
                defaultChair: barber.defaultChair,
            },
            availableBarbers: allActiveBarbers.map((b) => ({ id: b.id, name: b.name, role: b.role })),
            isAdminView: ctx.canSwitchBarber,
            selectedDate: dayKey,
            dailySchedule,
            appointments,
            activeReservationId: appointments.find((a) => a.status === "IN_PROGRESS")?.id ?? null,
            nextReservationId: appointments.find((a) => a.status === "CONFIRMED")?.id ?? null,
            metrics: {
                totalCount: reservations.length,
                completedCount,
                inProgressCount,
                upcomingCount,
                turnoverTotal,
            },
            earnings,
            activeBreak: activeBreak ? { blockId: activeBreak.id, startMinute: activeBreak.startMinute, endMinute: activeBreak.endMinute } : null,
            fetchedAt: new Date().toISOString(),
            canOperate: ctx.isOwnChair,
            todayKey: warsawToday(),
        },
    };
}

/** Historia rozliczonych wizyt klientów sprzed `beforeUtc` (najnowsze pierwsze, max 5 na klienta) + liczniki. */
async function loadClientHistories(clientIds: string[], beforeUtc: Date) {
    if (clientIds.length === 0) {
        return { historyByUser: new Map<string, ClientVisitHistoryItem[]>(), countByUser: new Map<string, number>() };
    }
    const [pastVisits, pastCounts] = await Promise.all([
        prisma.reservation.findMany({
            where: { userId: { in: clientIds }, status: "COMPLETED", startTime: { lt: beforeUtc } },
            select: {
                id: true,
                userId: true,
                startTime: true,
                internalNotes: true,
                barber: { select: { name: true } },
                services: { select: { service: { select: { name: true } } } },
            },
            orderBy: { startTime: "desc" },
            take: clientIds.length * HISTORY_PER_CLIENT * 4,
        }),
        prisma.reservation.groupBy({
            by: ["userId"],
            where: { userId: { in: clientIds }, status: "COMPLETED", startTime: { lt: beforeUtc } },
            _count: { id: true },
        }),
    ]);
    const historyByUser = new Map<string, ClientVisitHistoryItem[]>();
    for (const v of pastVisits) {
        const list = historyByUser.get(v.userId) ?? [];
        if (list.length >= HISTORY_PER_CLIENT) continue;
        list.push({
            reservationId: v.id,
            date: toWarsawDayKey(v.startTime),
            barberName: v.barber.name,
            services: v.services.map((s) => s.service.name),
            notes: v.internalNotes,
        });
        historyByUser.set(v.userId, list);
    }
    return { historyByUser, countByUser: new Map(pastCounts.map((g) => [g.userId, g._count.id])) };
}

function formatPhone(prefix: string | null | undefined, body: string | null | undefined): string {
    return body ? `${prefix || "+48"} ${body}` : "";
}

/**
 * Lekki ładunek dnia do odświeżania w tle (co ~30 s): grafik, kolejka ze statusami, aktywny klient,
 * trwająca przerwa i zarobki (silnik Raportów). Bez historii klientów i notatek.
 */
export async function getChairDay(barberId?: string, dateStr?: string): Promise<{ success: boolean; data?: ChairDay; error?: string }> {
    const ctx = await resolveChairContext(barberId);
    if ("error" in ctx) return { success: false, error: ctx.error };
    if (dateStr && !DAY_KEY_RE.test(dateStr)) return { success: false, error: "Nieprawidłowa data." };
    const res = await loadChairDay(ctx, dateStr || warsawToday());
    return res.success ? { success: true, data: res.data } : { success: false, error: res.error };
}

/** Szczegóły klienta wybranej wizyty (na żądanie): historia, notatki, formuła strzyżenia. */
export async function getChairClientDetails(reservationId: string): Promise<{ success: boolean; data?: ChairClientDetails; error?: string }> {
    const user = await assertStaffOrAdmin();
    const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        select: {
            id: true,
            barberId: true,
            startTime: true,
            internalNotes: true,
            user: {
                select: {
                    id: true,
                    fullName: true,
                    firstName: true,
                    lastName: true,
                    phonePrefix: true,
                    phoneBody: true,
                    email: true,
                    noShowCount: true,
                    isGuest: true,
                    technicalNotes: true,
                    cutProfile: {
                        select: {
                            sides: true,
                            fade: true,
                            top: true,
                            beard: true,
                            product: true,
                            notes: true,
                            updatedAt: true,
                            updatedBy: { select: { fullName: true } },
                        },
                    },
                },
            },
        },
    });
    if (!reservation) return { success: false, error: "Nie znaleziono wybranej wizyty." };
    const access = chairAccessFor(user, reservation.barberId);
    if (!access.allowed) return { success: false, error: access.error };

    const { start } = warsawDayBounds(toWarsawDayKey(reservation.startTime));
    const { historyByUser, countByUser } = await loadClientHistories([reservation.user.id], start);
    const cp = reservation.user.cutProfile;

    return {
        success: true,
        data: {
            reservationId: reservation.id,
            client: {
                id: reservation.user.id,
                fullName: reservation.user.fullName || `${reservation.user.firstName} ${reservation.user.lastName}`.trim(),
                phone: formatPhone(reservation.user.phonePrefix, reservation.user.phoneBody),
                email: reservation.user.email,
                noShowCount: reservation.user.noShowCount || 0,
                isGuest: Boolean(reservation.user.isGuest),
                technicalNotes: reservation.user.technicalNotes ?? null,
            },
            internalNotes: reservation.internalNotes,
            history: historyByUser.get(reservation.user.id) ?? [],
            previousVisitsCount: countByUser.get(reservation.user.id) ?? 0,
            cutProfile: cp
                ? {
                      sides: cp.sides,
                      fade: cp.fade,
                      top: cp.top,
                      beard: cp.beard,
                      product: cp.product,
                      notes: cp.notes,
                      updatedAt: cp.updatedAt.toISOString(),
                      updatedByName: cp.updatedBy?.fullName ?? null,
                  }
                : null,
        },
    };
}

function revalidateChairViews() {
    revalidatePath("/staff/my-chair");
    revalidatePath("/admin/calendar");
    revalidatePath("/profile/appointments");
}

/**
 * Zmiana statusu wizyty przy fotelu:
 * - IN_PROGRESS (start) i CONFIRMED (cofnięcie startu) – tylko własna wizyta, warunkowo i z audytem,
 * - NO_SHOW – kanoniczna polityka salonu (recordNoShowIncident: limit, wygasanie, bypass, blokada, idempotencja),
 * - COMPLETED – wyłącznie przez kasę (Rozlicz).
 */
export async function updateAppointmentStatusAction(
    reservationId: string,
    status: ReservationStatus,
    actedAt?: string
): Promise<{ success: boolean; error?: string; noShow?: { willBlock: boolean; isBypassed: boolean; newCount?: number; maxStrikes?: number; alreadyRecorded?: boolean } }> {
    const user = await assertStaffOrAdmin();

    if (status === "COMPLETED") {
        return { success: false, error: "Wizytę zamyka się przez „Rozlicz” (kasa) – status ustawi się po zapisaniu płatności." };
    }
    if (status !== "IN_PROGRESS" && status !== "NO_SHOW" && status !== "CONFIRMED") {
        return { success: false, error: "Ten status zmienia się w kalendarzu recepcji." };
    }

    try {
        const reservation = await prisma.reservation.findUnique({
            where: { id: reservationId },
            select: { id: true, status: true, barberId: true, user: { select: { fullName: true } } },
        });
        if (!reservation) {
            return { success: false, error: "Nie znaleziono wybranej wizyty." };
        }

        if (status === "NO_SHOW") {
            const access = noShowAccessFor(user, reservation.barberId);
            if (!access.allowed) return { success: false, error: access.error };
            const res = await recordNoShowIncident({ reservationId, adminUserId: user.id });
            if (!res.success) return { success: false, error: res.error || "Nie udało się oznaczyć nieobecności." };
            revalidateChairViews();
            return {
                success: true,
                noShow: { willBlock: res.willBlock, isBypassed: res.isBypassed, newCount: res.newCount, maxStrikes: res.maxStrikes, alreadyRecorded: res.alreadyRecorded },
            };
        }

        const access = chairAccessFor(user, reservation.barberId);
        if (!access.allowed || access.scope === "RECEPTION") {
            return { success: false, error: "Brak uprawnień do zmiany statusu tej rezerwacji." };
        }
        if (reservation.status === "NO_SHOW" && status === "CONFIRMED") {
            return { success: false, error: "Nieobecność cofa się przyciskiem „Cofnij nieobecność”." };
        }
        if (reservation.status === "COMPLETED" || reservation.status === "CANCELLED" || reservation.status === "NO_SHOW") {
            return { success: false, error: "Wizyta jest już zamknięta." };
        }
        const from: ReservationStatus = status === "IN_PROGRESS" ? "CONFIRMED" : "IN_PROGRESS";
        if (reservation.status === status) return { success: true };
        if (reservation.status !== from) {
            return { success: false, error: "Tej zmiany statusu nie da się wykonać przy fotelu." };
        }

        const now = Date.now();
        const acted = actedAt ? new Date(actedAt).getTime() : NaN;
        const startedAt = Number.isFinite(acted) && acted <= now && acted >= now - 6 * 3_600_000 ? new Date(acted) : new Date(now);
        const changed = await prisma.$transaction(async (tx) => {
            const res = await tx.reservation.updateMany({
                where: { id: reservationId, status: from },
                data: { status, startedAt: status === "IN_PROGRESS" ? startedAt : null },
            });
            if (res.count === 0) return false;
            await recordAuditLog({
                tx,
                userId: user.id,
                action: `APPOINTMENT_STATUS_${status}`,
                entity: "Reservation",
                entityId: reservationId,
                oldValues: { status: from },
                newValues: { status },
                reason: `Zmiana statusu wizyty przy fotelu: ${from} -> ${status} (Klient: ${reservation.user.fullName})`,
            });
            return true;
        });
        if (!changed) return { success: false, error: "Status wizyty zmienił się w międzyczasie – odśwież widok." };

        revalidateChairViews();
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas aktualizacji statusu wizyty przy fotelu:", error);
        return { success: false, error: "Wystąpił błąd podczas zmiany statusu wizyty." };
    }
}

/**
 * Cofnięcie nieobecności. Barber na własnej wizycie: do 30 min od oznaczenia (pomyłkowe tapnięcie / klient
 * jednak dotarł). Recepcja z MANAGE_NO_SHOW i administrator: bez limitu czasu. Ostrzeżenie jest zdejmowane
 * tylko, gdy licznik klienta nie zmienił się od incydentu.
 */
export async function undoNoShowAction(reservationId: string): Promise<{ success: boolean; error?: string; strikeReverted?: boolean }> {
    const user = await assertStaffOrAdmin();
    try {
        const reservation = await prisma.reservation.findUnique({ where: { id: reservationId }, select: { barberId: true } });
        if (!reservation) return { success: false, error: "Nie znaleziono wybranej wizyty." };
        const access = noShowAccessFor(user, reservation.barberId);
        if (!access.allowed) return { success: false, error: access.error };

        const res = await revertNoShowIncident({
            reservationId,
            actorUserId: user.id,
            windowMs: access.scope === "OWN_CHAIR" ? NO_SHOW_UNDO_WINDOW_MS : undefined,
        });
        if (!res.success) return { success: false, error: res.error };
        revalidateChairViews();
        return { success: true, strikeReverted: res.strikeReverted };
    } catch (error) {
        console.error("Błąd cofania nieobecności:", error);
        return { success: false, error: "Nie udało się cofnąć nieobecności." };
    }
}

/**
 * Zapisuje szybką notatkę o preferencjach klienta wykonaną bezpośrednio przy fotelu.
 */
export async function saveClientChairNoteAction(
    reservationId: string,
    notes: string
): Promise<{ success: boolean; error?: string }> {
    const user = await assertStaffOrAdmin();

    try {
        const reservation = await prisma.reservation.findUnique({
            where: { id: reservationId },
            select: { id: true, barberId: true, internalNotes: true },
        });

        if (!reservation) {
            return { success: false, error: "Nie znaleziono wybranej wizyty." };
        }

        const access = chairAccessFor(user, reservation.barberId);
        if (!access.allowed || access.scope === "RECEPTION") {
            return { success: false, error: "Brak uprawnień do edycji notatki tej wizyty." };
        }

        const oldNotes = reservation.internalNotes;
        await prisma.reservation.update({
            where: { id: reservationId },
            data: { internalNotes: notes.trim() || null },
        });

        await recordAuditLog({
            userId: user.id,
            action: "APPOINTMENT_NOTE_UPDATED",
            entity: "Reservation",
            entityId: reservationId,
            oldValues: { internalNotes: oldNotes },
            newValues: { internalNotes: notes.trim() },
            reason: "Aktualizacja notatek technicznych przy fotelu",
        });

        revalidatePath("/staff/my-chair");
        revalidatePath("/admin/calendar");

        return { success: true };
    } catch (error) {
        console.error("Błąd podczas zapisywania notatki przy fotelu:", error);
        return { success: false, error: "Nie udało się zapisać notatki." };
    }
}

/**
 * Ustala barbera, na którego fotelu działa akcja: własny profil, a dla administratora – wskazany.
 */
async function resolveActingBarberId(barberId?: string): Promise<{ userId: string; barberId: string } | { error: string }> {
    const user = await assertStaffOrAdmin();
    if (user.role === "ADMIN" && barberId) return { userId: user.id, barberId };
    if (user.barber?.id) {
        if (barberId && barberId !== user.barber.id) {
            return { error: "Możesz zarządzać tylko własnym fotelem." };
        }
        return { userId: user.id, barberId: user.barber.id };
    }
    return { error: "Brak przypisanego profilu barbera." };
}

/**
 * "Przerwa 15 min" jednym tapnięciem: blokada BARBER od teraz na 15 minut (TimeSlotBlock).
 * Pod blokadą barber-day – odmawia, gdy w tym oknie jest wizyta (wtedy właściwa akcja to „Spóźniam się”).
 */
export async function startQuickBreakAction(
    barberId?: string
): Promise<{ success: boolean; error?: string; until?: string }> {
    const actor = await resolveActingBarberId(barberId);
    if ("error" in actor) return { success: false, error: actor.error };

    const now = new Date();
    const day = toWarsawDayKey(now);
    const startMinute = getMinutesFromDate(now);
    const endMinute = startMinute + QUICK_BREAK_MINUTES;
    if (endMinute > 1440) {
        return { success: false, error: "Przerwa wykraczałaby poza dzisiejszy dzień." };
    }
    const windowStart = buildUtcDateFromLocal(day, startMinute);
    const windowEnd = buildUtcDateFromLocal(day, endMinute);

    try {
        const result = await withBarberDayLock(actor.barberId, day, async (tx) => {
            const collision = await tx.reservation.findFirst({
                where: {
                    barberId: actor.barberId,
                    status: { in: ["CONFIRMED", "IN_PROGRESS", "PENDING_PAYMENT"] },
                    startTime: { lt: windowEnd },
                    endTime: { gt: windowStart },
                },
                select: { status: true, startTime: true },
                orderBy: { startTime: "asc" },
            });
            if (collision) {
                return {
                    error:
                        collision.status === "IN_PROGRESS"
                            ? "Trwa wizyta w toku – najpierw ją rozlicz."
                            : `O ${minutesToTimeString(getMinutesFromDate(collision.startTime))} masz klienta. Użyj „Spóźniam się”, żeby przesunąć wizyty.`,
                };
            }

            const block = await tx.timeSlotBlock.create({
                data: {
                    title: "Przerwa 15 min",
                    category: "OTHER",
                    scope: "BARBER",
                    barberIds: [actor.barberId],
                    startDate: day,
                    endDate: day,
                    startMinute,
                    endMinute,
                    isAllDay: false,
                    isRecurring: false,
                    daysOfWeek: [],
                    reason: QUICK_BREAK_REASON,
                    isActive: true,
                },
                select: { id: true },
            });

            await recordAuditLog({
                userId: actor.userId,
                action: "BARBER_QUICK_BREAK",
                entity: "TimeSlotBlock",
                entityId: block.id,
                newValues: { barberId: actor.barberId, day, startMinute, endMinute },
                reason: "Przerwa 15 min (Mój fotel)",
                tx,
            });
            return { blockId: block.id };
        });

        if ("error" in result) return { success: false, error: result.error };

        revalidatePath("/staff/my-chair");
        revalidatePath("/admin/calendar");
        return { success: true, until: minutesToTimeString(endMinute) };
    } catch (error) {
        console.error("Błąd zakładania szybkiej przerwy:", error);
        return { success: false, error: "Nie udało się zapisać przerwy." };
    }
}

/**
 * "Spóźniam się +N min" z fotela – ta sama logika co w kalendarzu (przesunięcie + powiadomienia klientów).
 */
export async function markMyselfRunningLateAction(
    minutes: number = 15,
    barberId?: string
): Promise<{ success: boolean; error?: string; data?: RunningLateResult }> {
    const actor = await resolveActingBarberId(barberId);
    if ("error" in actor) return { success: false, error: actor.error };

    try {
        const data = await shiftBarberDayForDelay({
            barberId: actor.barberId,
            minutes,
            actorUserId: actor.userId,
            source: "MY_CHAIR",
        });
        revalidatePath("/staff/my-chair");
        revalidatePath("/admin/calendar");
        revalidatePath("/admin");
        return { success: true, data };
    } catch (error) {
        console.error("Błąd przesunięcia wizyt (Mój fotel):", error);
        return { success: false, error: error instanceof Error ? error.message : "Nie udało się przesunąć wizyt." };
    }
}

/**
 * „Zakończ przerwę”: zwalnia kalendarz od teraz. Przerwa jeszcze nierozpoczęta (start > teraz) jest wyłączana,
 * trwająca – skracana do bieżącej minuty (historia przerwy zostaje w kalendarzu i audycie).
 */
export async function endQuickBreakAction(barberId?: string): Promise<{ success: boolean; error?: string }> {
    const actor = await resolveActingBarberId(barberId);
    if ("error" in actor) return { success: false, error: actor.error };

    const now = new Date();
    const day = toWarsawDayKey(now);
    const nowMinute = getMinutesFromDate(now);

    try {
        const result = await withBarberDayLock(actor.barberId, day, async (tx) => {
            const block = await tx.timeSlotBlock.findFirst({
                where: {
                    scope: "BARBER",
                    barberIds: { has: actor.barberId },
                    startDate: day,
                    isActive: true,
                    reason: QUICK_BREAK_REASON,
                    endMinute: { gt: nowMinute },
                },
                orderBy: { startMinute: "asc" },
                select: { id: true, startMinute: true, endMinute: true },
            });
            if (!block) return { error: "Nie masz teraz aktywnej przerwy." };

            const deactivate = block.startMinute >= nowMinute;
            await tx.timeSlotBlock.update({
                where: { id: block.id },
                data: deactivate ? { isActive: false } : { endMinute: nowMinute },
            });
            await recordAuditLog({
                tx,
                userId: actor.userId,
                action: "BARBER_QUICK_BREAK_ENDED",
                entity: "TimeSlotBlock",
                entityId: block.id,
                oldValues: { startMinute: block.startMinute, endMinute: block.endMinute, isActive: true },
                newValues: deactivate ? { isActive: false } : { endMinute: nowMinute },
                reason: "Przerwa zakończona wcześniej (Mój fotel)",
            });
            return { ok: true as const };
        });
        if ("error" in result) return { success: false, error: result.error };

        revalidatePath("/staff/my-chair");
        revalidatePath("/admin/calendar");
        return { success: true };
    } catch (error) {
        console.error("Błąd kończenia przerwy:", error);
        return { success: false, error: "Nie udało się zakończyć przerwy." };
    }
}

/**
 * Podgląd „Spóźniam się +N min” bez zapisu i bez powiadomień: ile wizyt się przesunie, ilu klientów dostanie powiadomienie,
 * które wyjdą poza godziny pracy. Ten sam plan liczy zapis (computeRunningLatePlan) – podgląd = wykonanie.
 */
export async function previewRunningLateAction(
    minutes: number,
    barberId?: string
): Promise<{ success: boolean; error?: string; data?: RunningLatePlan }> {
    const actor = await resolveActingBarberId(barberId);
    if ("error" in actor) return { success: false, error: actor.error };
    try {
        const plan = await previewBarberDayDelay({ barberId: actor.barberId, minutes });
        return {
            success: true,
            data: {
                minutes: plan.minutes,
                extendedInProgressId: plan.extendedInProgressId,
                shifts: plan.shifts,
                overflowAfterWorkEnd: plan.overflowAfterWorkEnd,
                emailCount: plan.emailCount,
            },
        };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : "Nie udało się przygotować podglądu." };
    }
}

const LATE_TIP_METHODS = ["CASH", "CARD", "BLIK"] as const;

/**
 * Napiwek dopisany po rozliczeniu wizyty (np. po szybkim zakończeniu opłaconej wizyty): osobna transakcja „Napiwek”,
 * rachunek wizyty pozostaje bez zmian. Tylko własna wizyta, w dniu wizyty.
 * @param reservationId - Rozliczona wizyta.
 * @param amount - Kwota napiwku w zł (1–1000).
 * @param method - Forma płatności: gotówka, karta albo BLIK.
 */
export async function addLateTipAction(
    reservationId: string,
    amount: number,
    method: PosPaymentType
): Promise<{ success: boolean; error?: string; transactionNumber?: string }> {
    const user = await assertStaffOrAdmin();
    const tip = Math.round(Number(amount) * 100) / 100;
    if (!(tip >= 1 && tip <= 1000)) return { success: false, error: "Podaj kwotę napiwku od 1 do 1000 zł." };
    if (!(LATE_TIP_METHODS as readonly string[]).includes(method)) return { success: false, error: "Wybierz formę płatności." };
    try {
        const reservation = await prisma.reservation.findUnique({
            where: { id: reservationId },
            select: { id: true, barberId: true, userId: true, status: true, startTime: true, transaction: { select: { number: true } } },
        });
        if (!reservation) return { success: false, error: "Nie znaleziono wizyty." };
        const access = checkoutAccessFor(user, reservation.barberId);
        if (!access.allowed) return { success: false, error: access.error };
        if (reservation.status !== "COMPLETED") return { success: false, error: "Napiwek po rozliczeniu dodasz tylko do zakończonej wizyty." };
        if (toWarsawDayKey(reservation.startTime) !== toWarsawDayKey(new Date())) {
            return { success: false, error: "Napiwek po rozliczeniu można dodać tylko w dniu wizyty." };
        }

        const number = await prisma.$transaction(async (tx) => {
            const transactionNumber = await generateTransactionNumber(tx);
            const created = await tx.transaction.create({
                data: {
                    number: transactionNumber,
                    userId: reservation.userId,
                    totalAmount: tip,
                    tipAmount: tip,
                    paymentMethod: "ON_SITE",
                    paymentType: method,
                    type: "TIP",
                    barberId: reservation.barberId,
                    notes: `Napiwek po wizycie${reservation.transaction ? ` (rachunek ${reservation.transaction.number})` : ""}`,
                    payments: { create: paymentLinesCreateInput([{ method, amount: tip }]) },
                },
                select: { id: true, number: true },
            });
            await recordAuditLog({
                tx,
                userId: user.id,
                action: "LATE_TIP_ADDED",
                entity: "Transaction",
                entityId: created.id,
                newValues: { reservationId, amount: tip, method },
            });
            return created.number;
        });
        revalidateChairViews();
        revalidatePath("/admin/transactions");
        return { success: true, transactionNumber: number };
    } catch (error) {
        console.error("Błąd dodawania napiwku po rozliczeniu:", error);
        return { success: false, error: "Nie udało się zapisać napiwku." };
    }
}

/**
 * Zgłoszenie korekty rozliczonej wizyty do administratorów (cena, usługi). Barber nie zmienia rachunku sam;
 * korektę (zwrot albo dopłatę) wykonuje administrator w panelu.
 * @param reservationId - Rozliczona wizyta.
 * @param message - Opis, co jest do poprawienia (5–500 znaków).
 */
export async function requestCheckoutCorrectionAction(reservationId: string, message: string): Promise<{ success: boolean; error?: string }> {
    const user = await assertStaffOrAdmin();
    const text = message.trim().replace(/\s+/g, " ");
    if (text.length < 5) return { success: false, error: "Opisz, co trzeba poprawić (min. 5 znaków)." };
    if (text.length > 500) return { success: false, error: "Opis może mieć maks. 500 znaków." };
    try {
        const reservation = await prisma.reservation.findUnique({
            where: { id: reservationId },
            select: {
                id: true,
                barberId: true,
                status: true,
                startTime: true,
                user: { select: { fullName: true } },
                barber: { select: { name: true } },
                transaction: { select: { number: true } },
            },
        });
        if (!reservation) return { success: false, error: "Nie znaleziono wizyty." };
        const access = chairAccessFor(user, reservation.barberId);
        if (!access.allowed) return { success: false, error: access.error };
        if (reservation.status !== "COMPLETED") return { success: false, error: "Korektę zgłaszasz dla rozliczonej wizyty." };

        await notifyAdmins(prisma, {
            title: `Korekta rozliczenia: ${reservation.user.fullName}`,
            message: `${reservation.barber.name}, wizyta ${warsawVisitLabel(reservation.startTime)}${reservation.transaction ? `, rachunek ${reservation.transaction.number}` : ""}: ${text}`,
            linkUrl: "/admin/transactions",
        });
        await recordAuditLog({
            userId: user.id,
            action: "CHECKOUT_CORRECTION_REQUESTED",
            entity: "Reservation",
            entityId: reservationId,
            newValues: { message: text, transactionNumber: reservation.transaction?.number ?? null },
        });
        return { success: true };
    } catch (error) {
        console.error("Błąd zgłoszenia korekty:", error);
        return { success: false, error: "Nie udało się wysłać zgłoszenia." };
    }
}
