"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { parseStaffSettings, type StaffSettings } from "@/lib/staff/settings";
import { uploadMyAvatarAction } from "@/app/(site)/profile/actions";
import type { UploadImageResult } from "@/lib/storage/service-images";

/**
 * Zapis ustawień stanowiska własnego konta. Dane przechodzą przez parseStaffSettings (nieznane pola są odrzucane).
 * Grafik i przerwa obiadowa są ustawiane w panelu salonu.
 */
export async function saveStaffSettingsAction(input: StaffSettings): Promise<{ success?: boolean; error?: string; settings?: StaffSettings }> {
    const user = await assertStaffOrAdmin();
    if (typeof input !== "object" || input === null) return { error: "Nieprawidłowe ustawienia." };
    const settings = parseStaffSettings(input);
    const before = await prisma.user.findUnique({ where: { id: user.id }, select: { staffSettings: true } });

    await prisma.user.update({ where: { id: user.id }, data: { staffSettings: settings as unknown as Prisma.InputJsonValue } });
    await recordAuditLog({
        userId: user.id,
        action: "STAFF_SETTINGS_UPDATED",
        entity: "User",
        entityId: user.id,
        oldValues: { staffSettings: parseStaffSettings(before?.staffSettings) },
        newValues: { staffSettings: settings },
    });
    revalidatePath("/staff", "layout");
    return { success: true, settings };
}

/** Zdjęcie profilowe z poziomu stanowiska — ten sam zapis co w profilu klienta (User.avatarUrl). */
export async function uploadStaffAvatarAction(formData: FormData): Promise<UploadImageResult> {
    await assertStaffOrAdmin();
    const file = formData.get("file");
    if (!(file instanceof File)) return { success: false, error: "Nie przesłano zdjęcia." };
    const fd = new FormData();
    fd.append("avatarFile", file);
    const res = await uploadMyAvatarAction(fd);
    if (res.success) revalidatePath("/staff", "layout");
    return { success: res.success, url: res.avatarUrl, error: res.message };
}
