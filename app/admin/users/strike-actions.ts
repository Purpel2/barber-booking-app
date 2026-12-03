"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { NO_SHOW_RECORDED_ACTION, NO_SHOW_REVERTED_ACTION } from "@/lib/reservations/no-show";
import { planStrikeAdjustment, type StrikeOp } from "@/lib/reservations/strike-adjust";

export interface StrikeHistoryEntry {
    id: string;
    at: string;
    kind: "NO_SHOW" | "NO_SHOW_REVERTED" | "LATE_CANCEL_STRIKE" | "LATE_CANCEL_FORGIVEN" | "MANUAL_ADD" | "MANUAL_REMOVE" | "MANUAL_CLEAR" | "EXPIRED";
    label: string;
    reservationId: string | null;
    reason: string | null;
    actorName: string | null;
}

export interface StrikeEditorData {
    userId: string;
    fullName: string;
    count: number;
    maxStrikes: number;
    expirationDays: number;
    lastNoShowAt: string | null;
    lateCancelCount: number;
    bypass: boolean;
    isBlocked: boolean;
    autoUnblock: boolean;
    history: StrikeHistoryEntry[];
}

const USER_ACTIONS = ["NO_SHOW_STRIKE_ADDED", "NO_SHOW_STRIKE_REMOVED", "NO_SHOW_STRIKES_CLEARED", "NO_SHOW_EXPIRED"];
const RES_ACTIONS = [NO_SHOW_RECORDED_ACTION, NO_SHOW_REVERTED_ACTION, "APPOINTMENT_CANCELLED_BY_CLIENT"];

/** Dane okna edycji ostrzeżeń klienta: licznik, blokada, historia nieobecności i ustawienia limitu salonu. */
export async function getStrikeEditorAction(userId: string): Promise<StrikeEditorData | { error: string }> {
    await assertPermission("MANAGE_NO_SHOW");
    const [user, settings, reservations] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, fullName: true, noShowCount: true, lastNoShowAt: true, lateCancelCount: true, noShowBypass: true, isBlocked: true },
        }),
        prisma.salonSettings.findUnique({ where: { id: "default" }, select: { maxNoShowStrikes: true, noShowExpirationDays: true, autoUnblockOnClear: true } }),
        prisma.reservation.findMany({ where: { userId }, select: { id: true }, orderBy: { startTime: "desc" }, take: 300 }),
    ]);
    if (!user) return { error: "Nie znaleziono klienta." };

    const logs = await prisma.auditLog.findMany({
        where: {
            OR: [
                { entity: "User", entityId: userId, action: { in: USER_ACTIONS } },
                { entity: "Reservation", entityId: { in: reservations.map((r) => r.id) }, action: { in: RES_ACTIONS } },
            ],
        },
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
    });

    const history: StrikeHistoryEntry[] = [];
    for (const l of logs) {
        const nv = (l.newValues ?? {}) as Record<string, unknown>;
        let kind: StrikeHistoryEntry["kind"] | null = null;
        let label = "";
        if (l.action === NO_SHOW_RECORDED_ACTION) {
            kind = "NO_SHOW";
            label = nv.isBypassed ? "Nieobecność (klient zaufany, bez ostrzeżenia)" : `Nieobecność: ostrzeżenie ${String(nv.userNoShowCount ?? "")}`.trim();
        } else if (l.action === NO_SHOW_REVERTED_ACTION) {
            kind = "NO_SHOW_REVERTED";
            label = nv.strikeReverted ? "Cofnięto nieobecność wraz z ostrzeżeniem" : "Cofnięto nieobecność (licznik bez zmian)";
        } else if (l.action === "APPOINTMENT_CANCELLED_BY_CLIENT") {
            if (nv.lateCancel === "STRIKE") {
                kind = "LATE_CANCEL_STRIKE";
                label = `Odwołanie po terminie: ostrzeżenie ${String(nv.strikeCount ?? "")}`.trim();
            } else if (nv.lateCancel === "FORGIVEN" || nv.lateCancel === "BYPASSED") {
                kind = "LATE_CANCEL_FORGIVEN";
                label = nv.lateCancel === "FORGIVEN" ? "Odwołanie po terminie: pierwsze, wybaczone" : "Odwołanie po terminie (klient zaufany)";
            }
        } else if (l.action === "NO_SHOW_STRIKE_ADDED") {
            kind = "MANUAL_ADD";
            label = "Dodano ostrzeżenie ręcznie";
        } else if (l.action === "NO_SHOW_STRIKE_REMOVED") {
            kind = "MANUAL_REMOVE";
            label = "Usunięto ostrzeżenie ręcznie";
        } else if (l.action === "NO_SHOW_STRIKES_CLEARED") {
            kind = "MANUAL_CLEAR";
            label = "Wyczyszczono wszystkie ostrzeżenia";
        } else if (l.action === "NO_SHOW_EXPIRED") {
            kind = "EXPIRED";
            label = "Ostrzeżenia wygasły";
        }
        if (!kind) continue;
        history.push({
            id: l.id,
            at: l.createdAt.toISOString(),
            kind,
            label,
            reservationId: l.entity === "Reservation" ? l.entityId : null,
            reason: l.reason,
            actorName: l.user?.fullName ?? null,
        });
    }

    return {
        userId: user.id,
        fullName: user.fullName,
        count: user.noShowCount,
        maxStrikes: settings?.maxNoShowStrikes ?? 3,
        expirationDays: settings?.noShowExpirationDays ?? 60,
        lastNoShowAt: user.lastNoShowAt?.toISOString() ?? null,
        lateCancelCount: user.lateCancelCount,
        bypass: user.noShowBypass,
        isBlocked: user.isBlocked,
        autoUnblock: settings?.autoUnblockOnClear ?? true,
        history,
    };
}

/**
 * Zmienia liczbę ostrzeżeń klienta (dodaj, usuń, wyzeruj) z wymaganym powodem.
 * Blokuje lub odblokowuje konto zgodnie z limitem salonu i zapisuje zmianę w dzienniku.
 */
export async function adjustStrikesAction(
    userId: string,
    op: StrikeOp,
    reason: string
): Promise<{ success?: boolean; error?: string; count?: number; isBlocked?: boolean }> {
    const admin = await assertPermission("MANAGE_NO_SHOW");
    const why = reason.trim();
    if (why.length < 3) return { error: "Podaj powód zmiany (min. 3 znaki)." };

    const [user, settings] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { noShowCount: true, isBlocked: true, lastNoShowAt: true } }),
        prisma.salonSettings.findUnique({ where: { id: "default" }, select: { maxNoShowStrikes: true, autoUnblockOnClear: true } }),
    ]);
    if (!user) return { error: "Nie znaleziono klienta." };

    const plan = planStrikeAdjustment({
        op,
        count: user.noShowCount,
        isBlocked: user.isBlocked,
        maxStrikes: settings?.maxNoShowStrikes ?? 3,
        autoUnblock: settings?.autoUnblockOnClear ?? true,
    });
    if (plan.count === user.noShowCount && plan.isBlocked === user.isBlocked) return { error: "Brak zmian do zapisania." };

    const now = new Date();
    try {
        await prisma.$transaction(async (tx) => {
            const res = await tx.user.updateMany({
                where: { id: userId, noShowCount: user.noShowCount },
                data: {
                    noShowCount: plan.count,
                    isBlocked: plan.isBlocked,
                    ...(op === "ADD" ? { lastNoShowAt: now } : plan.count === 0 ? { lastNoShowAt: null } : {}),
                },
            });
            if (res.count === 0) throw new Error("CONFLICT");
            await tx.notification.create({
                data: {
                    userId,
                    type: "ANNOUNCEMENT",
                    title: op === "ADD" ? `Ostrzeżenie (${plan.count}/${settings?.maxNoShowStrikes ?? 3})` : op === "CLEAR" ? "Ostrzeżenia anulowane" : "Ostrzeżenie anulowane",
                    message:
                        op === "ADD"
                            ? `Salon dodał ostrzeżenie do Twojego konta: ${why}`
                            : op === "CLEAR"
                              ? "Salon wyczyścił ostrzeżenia na Twoim koncie."
                              : "Salon anulował jedno ostrzeżenie na Twoim koncie po wyjaśnieniu sytuacji.",
                    linkUrl: "/profile",
                },
            });
            await recordAuditLog({
                tx,
                userId: admin.id,
                action: op === "ADD" ? "NO_SHOW_STRIKE_ADDED" : op === "REMOVE" ? "NO_SHOW_STRIKE_REMOVED" : "NO_SHOW_STRIKES_CLEARED",
                entity: "User",
                entityId: userId,
                reason: why,
                oldValues: { noShowCount: user.noShowCount, isBlocked: user.isBlocked },
                newValues: { noShowCount: plan.count, isBlocked: plan.isBlocked },
            });
        });
    } catch (err) {
        if (err instanceof Error && err.message === "CONFLICT") return { error: "Licznik zmienił się w międzyczasie. Odśwież i spróbuj ponownie." };
        console.error("Błąd korekty ostrzeżeń:", err);
        return { error: "Nie udało się zapisać zmiany." };
    }

    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/calendar");
    return { success: true, count: plan.count, isBlocked: plan.isBlocked };
}
