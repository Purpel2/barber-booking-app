"use server";

import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";

/** Oznacza powiadomienia zalogowanego pracownika jako przeczytane (wszystkie albo jedno). */
export async function markStaffNotificationsReadAction(id?: string): Promise<{ success: boolean }> {
    const user = await assertStaffOrAdmin();
    await prisma.notification.updateMany({
        where: { userId: user.id, isRead: false, ...(id ? { id } : {}) },
        data: { isRead: true },
    });
    revalidatePath("/staff", "layout");
    return { success: true };
}
