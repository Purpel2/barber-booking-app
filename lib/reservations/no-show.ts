import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { notifyStaffUser } from "@/lib/staff/notify-staff";
import { warsawVisitLabel } from "@/lib/notifications/notify-user";

export interface NoShowEvaluation {
    rawStrikes: number;
    effectiveStrikes: number;
    isBypassed: boolean;
    isExpired: boolean;
    lastNoShowAt: Date | null;
    expiresAt: Date | null;
    daysRemaining: number;
    maxStrikes: number;
    isBlocked: boolean;
    enforceOnlinePayment: boolean;
    statusLabel: string;
    statusDescription: string;
}

/**
 * Czysta funkcja kalkulacji stanu No-Show (używana zarówno na serwerze jak i w symulatorze UI).
 */
export function evaluateNoShowState(params: {
    noShowCount: number;
    lastNoShowAt: Date | string | null;
    noShowBypass: boolean;
    isBlocked: boolean;
    maxNoShowStrikes?: number;
    expirationDays?: number;
    enforceOnlineOnStrikes?: boolean;
    referenceDate?: Date;
}): NoShowEvaluation {
    const now = params.referenceDate || new Date();
    const expirationDays = params.expirationDays ?? 60;
    const maxStrikes = params.maxNoShowStrikes ?? 3;
    const enforceOnline = params.enforceOnlineOnStrikes ?? true;
    const rawStrikes = Math.max(0, params.noShowCount || 0);

    const lastNoShowAt = params.lastNoShowAt ? new Date(params.lastNoShowAt) : null;

    if (params.noShowBypass) {
        return {
            rawStrikes,
            effectiveStrikes: 0,
            isBypassed: true,
            isExpired: false,
            lastNoShowAt,
            expiresAt: null,
            daysRemaining: 0,
            maxStrikes,
            isBlocked: false,
            enforceOnlinePayment: false,
            statusLabel: "Zaufany klient",
            statusDescription:
                "Salon oznaczył Cię jako zaufanego klienta: możesz płacić w salonie, nawet jeśli zdarzyła Ci się nieobecność.",
        };
    }

    if (rawStrikes === 0) {
        return {
            rawStrikes: 0,
            effectiveStrikes: 0,
            isBypassed: false,
            isExpired: false,
            lastNoShowAt: null,
            expiresAt: null,
            daysRemaining: 0,
            maxStrikes,
            isBlocked: params.isBlocked,
            enforceOnlinePayment: false,
            statusLabel: "Wszystko w porządku",
            statusDescription:
                "Nie masz nieobecności bez odwołania. Możesz płacić online albo w salonie.",
        };
    }

    if (lastNoShowAt) {
        const diffMs = now.getTime() - lastNoShowAt.getTime();
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        const expiresAt = new Date(lastNoShowAt.getTime() + expirationDays * 24 * 60 * 60 * 1000);

        if (diffDays >= expirationDays) {
            return {
                rawStrikes,
                effectiveStrikes: 0,
                isBypassed: false,
                isExpired: true,
                lastNoShowAt,
                expiresAt,
                daysRemaining: 0,
                maxStrikes,
                isBlocked: false,
                enforceOnlinePayment: false,
                statusLabel: "Ostrzeżenie wygasło",
                statusDescription: `Od ostatniej nieobecności minęło ponad ${expirationDays} dni, więc ostrzeżenie już nie obowiązuje.`,
            };
        }

        const daysRemaining = Math.max(1, expirationDays - diffDays);
        const willBlock = rawStrikes >= maxStrikes;

        return {
            rawStrikes,
            effectiveStrikes: rawStrikes,
            isBypassed: false,
            isExpired: false,
            lastNoShowAt,
            expiresAt,
            daysRemaining,
            maxStrikes,
            isBlocked: willBlock ? true : params.isBlocked,
            enforceOnlinePayment: enforceOnline,
            statusLabel: willBlock
                ? `Konto zablokowane (${rawStrikes}/${maxStrikes})`
                : `Ostrzeżenie za nieobecność (${rawStrikes}/${maxStrikes})`,
            statusDescription: willBlock
                ? `Masz ${rawStrikes} nieobecności bez odwołania (limit: ${maxStrikes}), więc rezerwacja online jest zablokowana. Zadzwoń do salonu.`
                : `Po nieobecności bez odwołania prosimy o płatność online przy rezerwacji. Ostrzeżenie wygaśnie za ${daysRemaining} dni.`,
        };
    }

    const willBlock = rawStrikes >= maxStrikes;
    return {
        rawStrikes,
        effectiveStrikes: rawStrikes,
        isBypassed: false,
        isExpired: false,
        lastNoShowAt: null,
        expiresAt: null,
        daysRemaining: expirationDays,
        maxStrikes,
        isBlocked: willBlock ? true : params.isBlocked,
        enforceOnlinePayment: enforceOnline,
        statusLabel: willBlock
            ? `Konto zablokowane (${rawStrikes}/${maxStrikes})`
            : `Ostrzeżenie za nieobecność (${rawStrikes}/${maxStrikes})`,
        statusDescription: willBlock
            ? `Rezerwacja online jest zablokowana z powodu nieobecności (${rawStrikes}/${maxStrikes}). Zadzwoń do salonu.`
            : `Ostrzeżenie za nieobecność (${rawStrikes}/${maxStrikes}). Prosimy o płatność online przy rezerwacji.`,
    };
}

/**
 * Sprawdza i w razie potrzeby automatycznie wygasza przedawnione ostrzeżenia No-Show dla pojedynczego użytkownika.
 */
export async function checkAndCleanExpiredNoShowForUser(userId: string): Promise<NoShowEvaluation | null> {
    if (!prisma.user?.findUnique) return null;

    const [user, settings] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                noShowCount: true,
                lastNoShowAt: true,
                noShowBypass: true,
                isBlocked: true,
            },
        }),
        prisma.salonSettings.findUnique({
            where: { id: "default" },
        }),
    ]);

    if (!user) return null;

    const expirationDays = settings?.noShowExpirationDays ?? 60;
    const maxStrikes = settings?.maxNoShowStrikes ?? 3;
    const autoUnblock = settings?.autoUnblockOnClear ?? true;

    const evaluation = evaluateNoShowState({
        noShowCount: user.noShowCount,
        lastNoShowAt: user.lastNoShowAt,
        noShowBypass: user.noShowBypass,
        isBlocked: user.isBlocked,
        maxNoShowStrikes: maxStrikes,
        expirationDays,
        enforceOnlineOnStrikes: settings?.enforceOnlineOnStrikes ?? true,
    });

    if (user.noShowCount > 0 && evaluation.isExpired) {
        await prisma.user.update({
            where: { id: userId },
            data: {
                noShowCount: 0,
                lastNoShowAt: null,
                ...(autoUnblock ? { isBlocked: false } : {}),
            },
        });

        await prisma.notification.create({
            data: {
                userId,
                title: "Ostrzeżenie za nieobecność wygasło",
                message: `Minęło ${expirationDays} dni od ostatniej nieobecności, więc ostrzeżenie wygasło. Możesz znowu płacić w salonie.`,
                type: "WARNING",
            },
        });

        await recordAuditLog({
            action: "NO_SHOW_EXPIRED",
            entity: "User",
            entityId: userId,
            reason: `Automatyczne wygaszenie flag No-Show po upływie ${expirationDays} dni.`,
            oldValues: { noShowCount: user.noShowCount, isBlocked: user.isBlocked },
            newValues: { noShowCount: 0, isBlocked: autoUnblock ? false : user.isBlocked },
        });

        return {
            ...evaluation,
            rawStrikes: 0,
            effectiveStrikes: 0,
            isBlocked: autoUnblock ? false : user.isBlocked,
        };
    }

    return evaluation;
}

/**
 * Zbiorczy proces wygaszania przedawnionych flag No-Show dla wszystkich klientów salonu.
 * Przeznaczony do regularnego uruchamiania w zadaniu Cron.
 */
export async function expireAllOutdatedNoShows(): Promise<{ expiredCount: number }> {
    if (!prisma.salonSettings?.findUnique || !prisma.user?.findMany) {
        return { expiredCount: 0 };
    }

    const settings = await prisma.salonSettings.findUnique({ where: { id: "default" } });
    const expirationDays = settings?.noShowExpirationDays ?? 60;
    const autoUnblock = settings?.autoUnblockOnClear ?? true;

    const cutoffDate = new Date(Date.now() - expirationDays * 24 * 60 * 60 * 1000);

    const outdatedUsers = await prisma.user.findMany({
        where: {
            noShowCount: { gt: 0 },
            lastNoShowAt: { lte: cutoffDate },
        },
        select: { id: true, noShowCount: true, isBlocked: true },
    });

    if (outdatedUsers.length === 0) {
        return { expiredCount: 0 };
    }

    for (const u of outdatedUsers) {
        await prisma.user.update({
            where: { id: u.id },
            data: {
                noShowCount: 0,
                lastNoShowAt: null,
                ...(autoUnblock ? { isBlocked: false } : {}),
            },
        });

        await prisma.notification.create({
            data: {
                userId: u.id,
                title: "Ostrzeżenie za nieobecność wygasło",
                message: `Twoje wcześniejsze ostrzeżenia wygasły automatycznie po ${expirationDays} dniach nienagannego zachowania. Dziękujemy!`,
                type: "WARNING",
            },
        });

        await recordAuditLog({
            action: "NO_SHOW_BATCH_EXPIRED",
            entity: "User",
            entityId: u.id,
            reason: `Automatyczne wygaszenie w cronie po ${expirationDays} dniach.`,
            oldValues: { noShowCount: u.noShowCount },
            newValues: { noShowCount: 0 },
        });
    }

    return { expiredCount: outdatedUsers.length };
}

export const NO_SHOW_RECORDED_ACTION = "APPOINTMENT_NO_SHOW_RECORDED";
export const NO_SHOW_REVERTED_ACTION = "APPOINTMENT_NO_SHOW_REVERTED";

export interface NoShowSnapshot {
    status: string;
    userNoShowCount: number;
    userLastNoShowAt: string | null;
    userIsBlocked: boolean;
}

export interface RecordNoShowResult {
    success: boolean;
    willBlock: boolean;
    isBypassed: boolean;
    alreadyRecorded?: boolean;
    newCount?: number;
    maxStrikes?: number;
    error?: string;
}

/** Informacja dla barbera o nieobecności klienta na jego wizycie (pomija oznaczenie przez niego samego). Nigdy nie rzuca. */
async function notifyBarberAboutNoShow(barberId: string, actorUserId: string | undefined, clientName: string, startTime: Date): Promise<void> {
    try {
        const barber = await prisma.barber.findUnique({ where: { id: barberId }, select: { userId: true } });
        if (!barber?.userId || barber.userId === actorUserId) return;
        await notifyStaffUser({
            userId: barber.userId,
            category: "CHANGES",
            title: "Nieobecność klienta",
            message: `${clientName} nie przyszedł na wizytę ${warsawVisitLabel(startTime)}. Termin jest oznaczony jako nieobecność.`,
            linkUrl: "/staff/my-chair",
        });
    } catch (err: unknown) {
        console.error("[No-show] Powiadomienie barbera nieudane:", err);
    }
}

/**
 * Rejestruje nieobecność klienta (No-Show) z uwzględnieniem bypassu i ustawień salonu; wspólna ścieżka kalendarza i „Mojego fotela”:
 * - zmiana statusu warunkowa w transakcji, więc dwa szybkie kliknięcia dają jedno ostrzeżenie,
 * - limit, 60-dniowe wygasanie (lastNoShowAt), bypass zaufanego klienta i automatyczna blokada,
 * - wpis w dzienniku z wykonawcą i migawką stanu klienta (podstawa dla `revertNoShowIncident`).
 */
export async function recordNoShowIncident(params: {
    reservationId: string;
    adminUserId?: string;
    notes?: string;
}): Promise<RecordNoShowResult> {
    const { reservationId, adminUserId, notes } = params;

    const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        include: { user: true },
    });

    if (!reservation) {
        return { success: false, willBlock: false, isBypassed: false, error: "Nie znaleziono rezerwacji." };
    }
    if (reservation.status === "NO_SHOW") {
        return { success: true, willBlock: false, isBypassed: Boolean(reservation.user.noShowBypass), alreadyRecorded: true };
    }
    if (reservation.status === "COMPLETED" || reservation.status === "CANCELLED") {
        return { success: false, willBlock: false, isBypassed: false, error: "Wizyta jest już zamknięta." };
    }

    const user = reservation.user;
    const settings = await prisma.salonSettings.findUnique({ where: { id: "default" } });
    const maxStrikes = settings?.maxNoShowStrikes ?? 3;

    const isBypassed = Boolean(user.noShowBypass);
    const nextCount = isBypassed ? user.noShowCount : user.noShowCount + 1;
    const willBlock = !isBypassed && nextCount >= maxStrikes;
    const expirationDays = settings?.noShowExpirationDays ?? 60;
    const fee = Number(settings?.noShowFeeAmount ?? 0);
    const feeNote = fee > 0 ? ` Zgodnie z regulaminem przy kolejnej wizycie doliczymy opłatę za nieobecność: ${fee.toFixed(2).replace(".", ",")} zł.` : "";
    const snapshot: NoShowSnapshot = {
        status: reservation.status,
        userNoShowCount: user.noShowCount,
        userLastNoShowAt: user.lastNoShowAt ? new Date(user.lastNoShowAt).toISOString() : null,
        userIsBlocked: Boolean(user.isBlocked),
    };

    const applied = await prisma.$transaction(async (tx) => {
        const changed = await tx.reservation.updateMany({
            where: { id: reservationId, status: { notIn: ["NO_SHOW", "COMPLETED", "CANCELLED"] } },
            data: {
                status: "NO_SHOW",
                internalNotes: notes || reservation.internalNotes || "Klient nie stawił się na wizycie (No-Show)",
                cancellationReason: `Niestawiennictwo (No-Show)${isBypassed ? " [Bypass aktywny]" : ""}`,
            },
        });
        if (changed.count === 0) return false;

        await tx.user.update({
            where: { id: user.id },
            data: {
                noShowCount: nextCount,
                lastNoShowAt: new Date(),
                isBlocked: willBlock ? true : user.isBlocked,
            },
        });

        if (isBypassed) {
            await tx.notification.create({
                data: {
                    userId: user.id,
                    title: "Informacja o nieobecności",
                    message:
                        "Odnotowaliśmy brak Twojej obecności na wizycie. Twój status zaufanego klienta (Bypass) chroni Twoje konto przed nałożeniem ograniczeń rezerwacji.",
                    type: "WARNING",
                },
            });
        } else {
            await tx.notification.create({
                data: {
                    userId: user.id,
                    title: willBlock
                        ? `Konto zablokowane: ${maxStrikes} nieobecności`
                        : `Ostrzeżenie: Niestawiennictwo (${nextCount}/${maxStrikes})`,
                    message: willBlock
                        ? `Twoje konto zostało automatycznie zablokowane z powodu ${maxStrikes} nieodwołanych wizyt. Skontaktuj się z recepcją salonu, aby wyjaśnić sytuację.${feeNote}`
                        : `Odnotowaliśmy brak Twojej obecności na zarezerwowanej wizycie. To Twoje ostrzeżenie (${nextCount}/${maxStrikes}). Wymagana będzie przedpłata online. Ostrzeżenie wygaśnie po ${expirationDays} dniach.${feeNote}`,
                    type: "WARNING",
                },
            });
        }

        await recordAuditLog({
            tx,
            userId: adminUserId,
            action: NO_SHOW_RECORDED_ACTION,
            entity: "Reservation",
            entityId: reservationId,
            reason: `Oznaczenie wizyty jako No-Show${isBypassed ? " (zastosowano bypass)" : ""}`,
            oldValues: snapshot,
            newValues: {
                status: "NO_SHOW",
                userId: user.id,
                userNoShowCount: nextCount,
                willBlock,
                isBypassed,
            },
        });
        return true;
    });

    if (!applied) {
        return { success: true, willBlock: false, isBypassed, alreadyRecorded: true };
    }
    await notifyBarberAboutNoShow(reservation.barberId, adminUserId, user.fullName, reservation.startTime);
    return { success: true, willBlock, isBypassed, newCount: nextCount, maxStrikes };
}

export const NO_SHOW_UNDO_WINDOW_MS = 30 * 60_000;

export interface RevertNoShowResult {
    success: boolean;
    strikeReverted?: boolean;
    error?: string;
}

/**
 * Cofa incydent No-Show: wizyta wraca do CONFIRMED, a konto klienta do stanu z migawki – ale tylko wtedy,
 * gdy licznik klienta nie zmienił się od incydentu (inne no-show, ręczny reset, wygaśnięcie). W przeciwnym
 * razie cofamy sam status i zostawiamy licznik do ręcznej decyzji w karcie klienta (bez nadpisywania cudzych zmian).
 * `windowMs` – limit czasu od oznaczenia (personel); brak = bez limitu (recepcja / administrator).
 */
export async function revertNoShowIncident(params: {
    reservationId: string;
    actorUserId: string;
    windowMs?: number;
    now?: Date;
}): Promise<RevertNoShowResult> {
    const { reservationId, actorUserId, windowMs } = params;
    const now = params.now ?? new Date();

    const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        select: { id: true, status: true, startTime: true, userId: true },
    });
    if (!reservation) return { success: false, error: "Nie znaleziono rezerwacji." };
    if (reservation.status !== "NO_SHOW") return { success: false, error: "Wizyta nie jest oznaczona jako nieobecność." };

    const incident = await prisma.auditLog.findFirst({
        where: { entity: "Reservation", entityId: reservationId, action: NO_SHOW_RECORDED_ACTION },
        orderBy: { createdAt: "desc" },
        select: { id: true, createdAt: true, oldValues: true, newValues: true },
    });
    if (windowMs != null) {
        if (!incident || now.getTime() - incident.createdAt.getTime() > windowMs) {
            return { success: false, error: "Minął czas na cofnięcie – poproś recepcję o zmianę w kalendarzu." };
        }
    }

    const before = (incident?.oldValues ?? null) as Partial<NoShowSnapshot> | null;
    const after = (incident?.newValues ?? null) as { userNoShowCount?: number; willBlock?: boolean; isBypassed?: boolean } | null;

    const result = await prisma.$transaction(async (tx) => {
        const changed = await tx.reservation.updateMany({
            where: { id: reservationId, status: "NO_SHOW" },
            data: { status: "CONFIRMED", cancellationReason: null },
        });
        if (changed.count === 0) return { reverted: false, strikeReverted: false };

        let strikeReverted = false;
        const client = await tx.user.findUnique({
            where: { id: reservation.userId },
            select: { noShowCount: true, isBlocked: true },
        });
        const canRestore =
            client &&
            before &&
            after &&
            !after.isBypassed &&
            typeof before.userNoShowCount === "number" &&
            client.noShowCount === after.userNoShowCount;
        if (canRestore) {
            await tx.user.update({
                where: { id: reservation.userId },
                data: {
                    noShowCount: before.userNoShowCount,
                    lastNoShowAt: before.userLastNoShowAt ? new Date(before.userLastNoShowAt) : null,
                    ...(after.willBlock && !before.userIsBlocked ? { isBlocked: false } : {}),
                },
            });
            await tx.notification.create({
                data: {
                    userId: reservation.userId,
                    title: "Ostrzeżenie anulowane",
                    message: "Nieobecność została oznaczona przez pomyłkę i ostrzeżenie zostało usunięte z Twojego konta.",
                    type: "WARNING",
                },
            });
            strikeReverted = true;
        }

        await recordAuditLog({
            tx,
            userId: actorUserId,
            action: NO_SHOW_REVERTED_ACTION,
            entity: "Reservation",
            entityId: reservationId,
            reason: strikeReverted ? "Cofnięcie nieobecności wraz z ostrzeżeniem" : "Cofnięcie nieobecności (licznik bez zmian)",
            oldValues: { status: "NO_SHOW", userNoShowCount: client?.noShowCount ?? null },
            newValues: { status: "CONFIRMED", userNoShowCount: strikeReverted ? before?.userNoShowCount : client?.noShowCount ?? null, strikeReverted },
        });
        return { reverted: true, strikeReverted };
    });

    if (!result.reverted) return { success: false, error: "Wizyta została już zmieniona – odśwież widok." };
    return { success: true, strikeReverted: result.strikeReverted };
}
