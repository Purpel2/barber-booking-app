"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { toWarsawDayKey } from "@/lib/db/locks";
import { rangesOverlap, TIME_OFF_REASON_MAX, validateTimeOffRange } from "@/lib/staff/time-off";

/**
 * Złożenie wniosku urlopowego przez barbera; akceptuje go administrator w /admin/staff.
 * Wniosek nie zmienia grafiku do czasu akceptacji.
 */
export async function requestTimeOffAction(input: { startDate: string; endDate: string; reason?: string }): Promise<{ success?: boolean; error?: string }> {
    const user = await assertStaffOrAdmin();
    const barberId = user.barber?.id;
    if (!barberId) return { error: "Twoje konto nie jest połączone z profilem barbera." };

    const invalid = validateTimeOffRange(input.startDate, input.endDate, toWarsawDayKey(new Date()));
    if (invalid) return { error: invalid };
    const reason = input.reason?.trim().slice(0, TIME_OFF_REASON_MAX) || null;

    const open = await prisma.timeOffRequest.findMany({
        where: { barberId, status: { in: ["PENDING", "APPROVED"] }, endDate: { gte: input.startDate } },
        select: { startDate: true, endDate: true },
    });
    if (open.some((r) => rangesOverlap(r, input))) {
        return { error: "Masz już wniosek obejmujący część tych dni." };
    }

    const row = await prisma.timeOffRequest.create({
        data: { barberId, startDate: input.startDate, endDate: input.endDate, reason },
    });

    const reviewers = await prisma.user.findMany({
        where: {
            isArchived: false,
            OR: [
                { role: "ADMIN" },
                { role: "STAFF", OR: [{ customPermissions: { has: "MANAGE_SCHEDULES" } }, { staffRole: { permissions: { has: "MANAGE_SCHEDULES" } } }] },
            ],
            NOT: { id: user.id },
        },
        select: { id: true },
    });
    if (reviewers.length > 0) {
        await prisma.notification.createMany({
            data: reviewers.map((r) => ({
                userId: r.id,
                title: "Nowy wniosek urlopowy",
                message: `${user.barber?.name ?? "Barber"}: ${input.startDate} – ${input.endDate}${reason ? ` (${reason})` : ""}.`,
                type: "ANNOUNCEMENT" as const,
                linkUrl: "/admin/staff?tab=timeoff",
            })),
        });
    }

    await recordAuditLog({ userId: user.id, action: "TIME_OFF_REQUESTED", entity: "TimeOffRequest", entityId: row.id, newValues: { ...input, reason } });
    revalidatePath("/staff/schedule");
    revalidatePath("/admin/staff");
    return { success: true };
}

/** Barber wycofuje własny, jeszcze nierozpatrzony wniosek. */
export async function cancelTimeOffAction(requestId: string): Promise<{ success?: boolean; error?: string }> {
    const user = await assertStaffOrAdmin();
    const barberId = user.barber?.id;
    if (!barberId) return { error: "Brak profilu barbera." };

    const res = await prisma.timeOffRequest.updateMany({
        where: { id: requestId, barberId, status: "PENDING" },
        data: { status: "CANCELLED" },
    });
    if (res.count === 0) return { error: "Wniosek został już rozpatrzony albo nie istnieje." };

    await recordAuditLog({ userId: user.id, action: "TIME_OFF_CANCELLED", entity: "TimeOffRequest", entityId: requestId });
    revalidatePath("/staff/schedule");
    revalidatePath("/admin/staff");
    return { success: true };
}
