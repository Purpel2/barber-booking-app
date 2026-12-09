"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { validateReplyTemplate, type ReplyTemplateInput, type ReviewReplyTemplateItem } from "@/lib/cms/review-reply-templates";

type TemplateResult = { success: true; template: ReviewReplyTemplateItem } | { success: false; error: string };

const SELECT = { id: true, label: true, text: true, minRating: true, maxRating: true, order: true } as const;

/** Dodaje formułkę odpowiedzi na końcu listy. Wymaga MANAGE_COMMUNICATIONS. */
export async function createReplyTemplateAction(input: ReplyTemplateInput): Promise<TemplateResult> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const checked = validateReplyTemplate(input);
    if ("error" in checked) return { success: false, error: checked.error };
    try {
        const last = await prisma.reviewReplyTemplate.aggregate({ _max: { order: true } });
        const template = await prisma.reviewReplyTemplate.create({ data: { ...checked.value, order: (last._max.order ?? -1) + 1 }, select: SELECT });
        await recordAuditLog({ userId: admin.id, action: "REVIEW_REPLY_TEMPLATE_CREATED", entity: "ReviewReplyTemplate", entityId: template.id, newValues: checked.value });
        revalidatePath("/admin/cms");
        return { success: true, template };
    } catch (error) {
        console.error("Błąd dodawania formułki:", error);
        return { success: false, error: "Nie udało się dodać formułki." };
    }
}

/** Zmienia nazwę, treść albo zakres ocen formułki. Wymaga MANAGE_COMMUNICATIONS. */
export async function updateReplyTemplateAction(id: string, input: ReplyTemplateInput): Promise<TemplateResult> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const checked = validateReplyTemplate(input);
    if ("error" in checked) return { success: false, error: checked.error };
    try {
        const template = await prisma.reviewReplyTemplate.update({ where: { id }, data: checked.value, select: SELECT });
        await recordAuditLog({ userId: admin.id, action: "REVIEW_REPLY_TEMPLATE_UPDATED", entity: "ReviewReplyTemplate", entityId: id, newValues: checked.value });
        revalidatePath("/admin/cms");
        return { success: true, template };
    } catch (error) {
        console.error("Błąd zapisu formułki:", error);
        return { success: false, error: "Nie udało się zapisać formułki." };
    }
}

/** Usuwa formułkę. Odpowiedzi już opublikowane z jej użyciem zostają bez zmian. Wymaga MANAGE_COMMUNICATIONS. */
export async function deleteReplyTemplateAction(id: string): Promise<{ success: true } | { success: false; error: string }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    try {
        const deleted = await prisma.reviewReplyTemplate.delete({ where: { id }, select: { label: true } });
        await recordAuditLog({ userId: admin.id, action: "REVIEW_REPLY_TEMPLATE_DELETED", entity: "ReviewReplyTemplate", entityId: id, newValues: deleted });
        revalidatePath("/admin/cms");
        return { success: true };
    } catch (error) {
        console.error("Błąd usuwania formułki:", error);
        return { success: false, error: "Nie udało się usunąć formułki." };
    }
}

/** Zapisuje kolejność formułek (kolejność w menu przy opinii). Wymaga MANAGE_COMMUNICATIONS. */
export async function saveReplyTemplateOrderAction(orderedIds: string[]): Promise<{ success: true } | { success: false; error: string }> {
    await assertPermission("MANAGE_COMMUNICATIONS");
    try {
        await prisma.$transaction(orderedIds.map((id, order) => prisma.reviewReplyTemplate.update({ where: { id }, data: { order } })));
        revalidatePath("/admin/cms");
        return { success: true };
    } catch (error) {
        console.error("Błąd zapisu kolejności formułek:", error);
        return { success: false, error: "Nie udało się zapisać kolejności." };
    }
}
