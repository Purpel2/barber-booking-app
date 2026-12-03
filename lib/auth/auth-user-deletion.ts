import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { createAdminClient } from "@/utils/supabase/admin";
import { notifyAdmins } from "@/lib/finance/staff-alerts";

/**
 * Usuwa konto logowania w Supabase Auth po anonimizacji profilu w bazie (RODO art. 17).
 * Bez tego e-mail i hasło zostają w Supabase, a osoba nadal może się zalogować.
 * Błąd nie cofa anonimizacji: zapisuje AUTH_DELETE_FAILED w dzienniku i powiadamia administratorów o ręcznym usunięciu konta w Supabase.
 */
export async function deleteSupabaseAuthUser(params: {
    userId: string;
    actorUserId: string | null;
    requestedBy: "SELF" | "ADMIN";
}): Promise<{ ok: true } | { ok: false; error: string }> {
    const { userId, actorUserId, requestedBy } = params;
    try {
        const { error } = await createAdminClient().auth.admin.deleteUser(userId);
        if (error && !/not.?found/i.test(error.message)) throw new Error(error.message);
        await recordAuditLog({
            userId: actorUserId,
            action: "AUTH_USER_DELETED",
            entity: "User",
            entityId: userId,
            newValues: { requestedBy },
            reason: "Usunięcie konta logowania po anonimizacji (RODO art. 17)",
        });
        return { ok: true };
    } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        console.error("[auth-user-deletion] Nie udało się usunąć konta Supabase:", error);
        try {
            await recordAuditLog({
                userId: actorUserId,
                action: "AUTH_DELETE_FAILED",
                entity: "User",
                entityId: userId,
                newValues: { requestedBy, error },
                reason: "Profil zanonimizowany, konto logowania wymaga ręcznego usunięcia",
            });
            await notifyAdmins(prisma, {
                title: "Usuń konto logowania ręcznie",
                message: `Profil #${userId.slice(-6).toUpperCase()} został zanonimizowany, ale konta w Supabase Auth nie udało się usunąć (${error}). Usuń je w panelu Supabase → Authentication.`,
                linkUrl: "/admin/audit",
            });
        } catch (logErr) {
            console.error("[auth-user-deletion] Nie udało się zapisać alertu:", logErr);
        }
        return { ok: false, error };
    }
}
