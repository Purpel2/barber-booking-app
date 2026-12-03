"use server";

import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin, hasPermission, type CurrentUserWithStaff } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { revalidatePath } from "next/cache";
import { normalizeCutFormula, type ClientCutProfileView, type CutFormula } from "@/lib/clients/cut-profile";

/**
 * Czy użytkownik ma dostęp do formuły strzyżenia klienta:
 * administrator, pracownik z VIEW_CUSTOMERS albo barber, u którego klient ma lub miał wizytę.
 */
async function canAccessClient(user: CurrentUserWithStaff, clientId: string): Promise<boolean> {
    if (user.role === "ADMIN" || hasPermission(user, "VIEW_CUSTOMERS")) return true;
    if (!user.barber?.id) return false;
    const visit = await prisma.reservation.findFirst({ where: { userId: clientId, barberId: user.barber.id }, select: { id: true } });
    return Boolean(visit);
}

const PROFILE_SELECT = {
    sides: true,
    fade: true,
    top: true,
    beard: true,
    product: true,
    notes: true,
    updatedAt: true,
    updatedBy: { select: { fullName: true } },
} as const;

type ProfileRow = {
    sides: string | null;
    fade: string | null;
    top: string | null;
    beard: string | null;
    product: string | null;
    notes: string | null;
    updatedAt: Date;
    updatedBy: { fullName: string } | null;
};

const toView = (p: ProfileRow): ClientCutProfileView => ({
    sides: p.sides,
    fade: p.fade,
    top: p.top,
    beard: p.beard,
    product: p.product,
    notes: p.notes,
    updatedAt: p.updatedAt.toISOString(),
    updatedByName: p.updatedBy?.fullName ?? null,
});

/** Zapis formuły strzyżenia (utworzenie lub aktualizacja) z autorem zmiany i wpisem w dzienniku. */
export async function upsertClientCutProfile(clientId: string, formula: CutFormula): Promise<{ success: boolean; data?: ClientCutProfileView; error?: string }> {
    const user = await assertStaffOrAdmin();
    if (!(await canAccessClient(user, clientId))) return { success: false, error: "Brak dostępu do karty tego klienta." };

    const normalized = normalizeCutFormula(formula);
    if ("error" in normalized) return { success: false, error: normalized.error };

    try {
        const client = await prisma.user.findUnique({ where: { id: clientId }, select: { id: true, isArchived: true } });
        if (!client || client.isArchived) return { success: false, error: "Nie znaleziono klienta." };

        const row = await prisma.$transaction(async (tx) => {
            const before = await tx.clientCutProfile.findUnique({
                where: { userId: clientId },
                select: { sides: true, fade: true, top: true, beard: true, product: true, notes: true },
            });
            const saved = await tx.clientCutProfile.upsert({
                where: { userId: clientId },
                create: { userId: clientId, ...normalized.value, updatedById: user.id },
                update: { ...normalized.value, updatedById: user.id },
                select: PROFILE_SELECT,
            });
            await recordAuditLog({
                tx,
                userId: user.id,
                action: before ? "CLIENT_CUT_PROFILE_UPDATED" : "CLIENT_CUT_PROFILE_CREATED",
                entity: "User",
                entityId: clientId,
                oldValues: before ?? undefined,
                newValues: normalized.value,
                reason: "Formuła strzyżenia (Mój fotel)",
            });
            return saved;
        });

        revalidatePath("/staff/my-chair");
        revalidatePath(`/admin/users/${clientId}`);
        return { success: true, data: toView(row) };
    } catch (error) {
        console.error("Błąd zapisu formuły strzyżenia:", error);
        return { success: false, error: "Nie udało się zapisać formuły." };
    }
}
