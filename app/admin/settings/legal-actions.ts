"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { isLegalDocumentKind, type LegalDocumentKind } from "@/lib/legal-documents";
import { deleteLegalDocument, uploadLegalDocument } from "@/lib/storage/legal-documents";

export interface LegalDocumentState {
    url: string | null;
    updatedAt: string | null;
}

export type LegalDocumentActionResult = { success: true; document: LegalDocumentState } | { success: false; error: string };

const COLUMNS = {
    terms: { url: "termsPdfUrl", updatedAt: "termsPdfUpdatedAt" },
    privacy: { url: "privacyPdfUrl", updatedAt: "privacyPdfUpdatedAt" },
} as const satisfies Record<LegalDocumentKind, { url: string; updatedAt: string }>;

async function currentUrl(kind: LegalDocumentKind): Promise<string | null> {
    const row = await prisma.salonSettings.findUnique({ where: { id: "default" }, select: { termsPdfUrl: true, privacyPdfUrl: true } });
    return (kind === "terms" ? row?.termsPdfUrl : row?.privacyPdfUrl) ?? null;
}

async function saveDocument(kind: LegalDocumentKind, url: string | null): Promise<Date | null> {
    const updatedAt = url ? new Date() : null;
    const cols = COLUMNS[kind];
    const data = { [cols.url]: url, [cols.updatedAt]: updatedAt };
    await prisma.salonSettings.upsert({ where: { id: "default" }, update: data, create: { id: "default", ...data } });
    return updatedAt;
}

/**
 * Wgrywa nowy PDF dokumentu prawnego (FormData: `kind` = terms | privacy, `file`). Po zapisie w bazie
 * usuwa poprzednio wgrany plik, więc w Storage zostaje tylko aktualna wersja. Wymaga MANAGE_SETTINGS.
 */
export async function uploadLegalDocumentAction(formData: FormData): Promise<LegalDocumentActionResult> {
    const admin = await assertPermission("MANAGE_SETTINGS");
    const kind = formData.get("kind");
    const file = formData.get("file");
    if (!isLegalDocumentKind(kind)) return { success: false, error: "Nieznany dokument." };
    if (!(file instanceof File)) return { success: false, error: "Wybierz plik PDF." };

    try {
        const previous = await currentUrl(kind);
        const upload = await uploadLegalDocument(kind, new Uint8Array(await file.arrayBuffer()));
        if (!upload.success) return upload;

        const updatedAt = await saveDocument(kind, upload.url);
        if (previous && previous !== upload.url) await deleteLegalDocument(previous);

        await recordAuditLog({
            userId: admin.id,
            action: "LEGAL_DOCUMENT_UPDATED",
            entity: "SalonSettings",
            entityId: "default",
            newValues: { kind, fileName: file.name, size: file.size },
        });
        revalidatePath("/", "layout");
        return { success: true, document: { url: upload.url, updatedAt: updatedAt?.toISOString() ?? null } };
    } catch (error) {
        console.error("Błąd wgrywania dokumentu prawnego:", error);
        return { success: false, error: "Nie udało się zapisać dokumentu." };
    }
}

/** Usuwa wgrany PDF i przywraca domyślny plik dokumentu z aplikacji. Wymaga MANAGE_SETTINGS. */
export async function resetLegalDocumentAction(kind: LegalDocumentKind): Promise<LegalDocumentActionResult> {
    const admin = await assertPermission("MANAGE_SETTINGS");
    if (!isLegalDocumentKind(kind)) return { success: false, error: "Nieznany dokument." };
    try {
        const previous = await currentUrl(kind);
        await saveDocument(kind, null);
        if (previous) await deleteLegalDocument(previous);
        await recordAuditLog({ userId: admin.id, action: "LEGAL_DOCUMENT_RESET", entity: "SalonSettings", entityId: "default", newValues: { kind } });
        revalidatePath("/", "layout");
        return { success: true, document: { url: null, updatedAt: null } };
    } catch (error) {
        console.error("Błąd przywracania dokumentu prawnego:", error);
        return { success: false, error: "Nie udało się przywrócić dokumentu." };
    }
}
