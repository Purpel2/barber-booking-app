"use server";

import { notifyStaffUser } from "@/lib/staff/notify-staff";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { canTransition } from "@/lib/staff/time-off";
import { previewScheduleExceptionAction, saveScheduleExceptionAction, type ExceptionCollisionItem } from "./exception-actions";

/**
 * Wczytuje oczekujący wniosek urlopowy do akceptacji.
 * Akceptacja tworzy wyjątek „Nieobecność” tym samym przepływem co ręczny wyjątek (z kolizjami), powiadamia barbera i zapisuje zdarzenie w dzienniku.
 */

async function loadPending(requestId: string) {
    return prisma.timeOffRequest.findUnique({
        where: { id: requestId },
        include: { barber: { select: { name: true, userId: true } } },
    });
}

/** Podgląd kolizji z wizytami dla wniosku urlopowego przed akceptacją. */
export async function previewTimeOffAction(requestId: string): Promise<{ error?: string; collisions?: ExceptionCollisionItem[] }> {
    await assertPermission("MANAGE_SCHEDULES");
    const req = await loadPending(requestId);
    if (!req) return { error: "Wniosek nie istnieje." };
    return previewScheduleExceptionAction({ barberId: req.barberId, type: "ABSENCE", startDate: req.startDate, endDate: req.endDate, reason: req.reason ?? "Urlop" });
}

/**
 * Akceptuje wniosek urlopowy: tworzy wyjątek „Nieobecność” w grafiku i powiadamia barbera.
 * Gdy urlop koliduje z wizytami, zwraca kolizje do potwierdzenia.
 */
export async function approveTimeOffAction(
    requestId: string,
    note?: string
): Promise<{ success?: boolean; error?: string; collisions?: ExceptionCollisionItem[] }> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    const req = await loadPending(requestId);
    if (!req) return { error: "Wniosek nie istnieje." };
    if (!canTransition(req.status, "APPROVED")) return { error: "Wniosek został już rozpatrzony." };

    const claimed = await prisma.timeOffRequest.updateMany({
        where: { id: requestId, status: "PENDING" },
        data: { status: "APPROVED", reviewedById: admin.id, reviewedAt: new Date(), reviewNote: note?.trim() || null },
    });
    if (claimed.count === 0) return { error: "Wniosek został już rozpatrzony." };

    const saved = await saveScheduleExceptionAction({
        barberId: req.barberId,
        type: "ABSENCE",
        startDate: req.startDate,
        endDate: req.endDate,
        reason: req.reason ? `Urlop: ${req.reason}` : "Urlop",
    });
    if (saved.error || !saved.success) {
        await prisma.timeOffRequest.update({
            where: { id: requestId },
            data: { status: "PENDING", reviewedById: null, reviewedAt: null, reviewNote: null },
        });
        return { error: saved.error ?? "Nie udało się zapisać nieobecności w grafiku." };
    }

    await prisma.timeOffRequest.update({ where: { id: requestId }, data: { dayOffId: saved.entityId ?? null } });

    if (req.barber.userId) {
        await notifyStaffUser({
            userId: req.barber.userId,
            category: "SCHEDULE",
            title: "Wniosek urlopowy zaakceptowany",
            message: `Urlop ${req.startDate} – ${req.endDate} został dodany do grafiku.${note?.trim() ? ` Uwagi: ${note.trim()}` : ""}`,
            linkUrl: "/staff/schedule",
        });
    }

    await recordAuditLog({
        userId: admin.id,
        action: "TIME_OFF_APPROVED",
        entity: "TimeOffRequest",
        entityId: requestId,
        oldValues: { status: "PENDING" },
        newValues: { status: "APPROVED", dayOffId: saved.entityId, collisions: saved.collisions?.length ?? 0 },
    });
    revalidatePath("/admin/staff");
    revalidatePath("/staff/schedule");
    return { success: true, collisions: saved.collisions };
}

/** Odrzuca wniosek urlopowy z powodem (min. 3 znaki) i powiadamia barbera. */
export async function rejectTimeOffAction(requestId: string, note: string): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    const reviewNote = note.trim();
    if (reviewNote.length < 3) return { error: "Podaj powód odrzucenia (min. 3 znaki)." };
    const req = await loadPending(requestId);
    if (!req) return { error: "Wniosek nie istnieje." };

    const res = await prisma.timeOffRequest.updateMany({
        where: { id: requestId, status: "PENDING" },
        data: { status: "REJECTED", reviewedById: admin.id, reviewedAt: new Date(), reviewNote: reviewNote.slice(0, 300) },
    });
    if (res.count === 0) return { error: "Wniosek został już rozpatrzony." };

    if (req.barber.userId) {
        await notifyStaffUser({
            userId: req.barber.userId,
            category: "SCHEDULE",
            title: "Wniosek urlopowy odrzucony",
            message: `Wniosek ${req.startDate} – ${req.endDate}: ${reviewNote}`,
            linkUrl: "/staff/schedule",
        });
    }
    await recordAuditLog({
        userId: admin.id,
        action: "TIME_OFF_REJECTED",
        entity: "TimeOffRequest",
        entityId: requestId,
        oldValues: { status: "PENDING" },
        newValues: { status: "REJECTED", reviewNote },
    });
    revalidatePath("/admin/staff");
    revalidatePath("/staff/schedule");
    return { success: true };
}
