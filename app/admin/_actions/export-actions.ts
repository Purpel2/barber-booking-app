"use server";

import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";

/**
 * Zgoda serwera na eksport CSV (dane klientów, transakcje, raporty): wymaga EXPORT_DATA.
 * Eksport trafia do dziennika zdarzeń (kto, co, ile wierszy).
 */
export async function authorizeDataExportAction(input: { filename: string; rowCount: number; scope?: string }): Promise<{ ok: boolean; error?: string }> {
    let user;
    try {
        user = await assertPermission("EXPORT_DATA");
    } catch {
        return { ok: false, error: "Brak uprawnienia do eksportu danych (EXPORT_DATA)." };
    }
    await recordAuditLog({
        userId: user.id,
        action: "DATA_EXPORTED",
        entity: "Export",
        entityId: input.filename.slice(0, 120),
        newValues: { rowCount: input.rowCount, scope: input.scope ?? null },
        reason: `Eksport CSV: ${input.filename}`,
    });
    return { ok: true };
}
