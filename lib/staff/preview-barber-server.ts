import "server-only";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { hasPermission, type CurrentUserWithStaff } from "@/lib/auth/has-permission";
import { PREVIEW_BARBER_COOKIE } from "./preview-barber";

/** Czy konto ogląda cudze fotele (admin albo recepcja bez profilu barbera). */
export function canPreviewOtherChairs(user: CurrentUserWithStaff): boolean {
    return user.role === "ADMIN" || (!user.barber && hasPermission(user, "MANAGE_APPOINTMENTS"));
}

/**
 * Barber do podglądu dla konta bez własnego fotela: wybór zapamiętany na urządzeniu (ciasteczko),
 * a bez niego (albo gdy barber jest już nieaktywny) — pierwszy aktywny alfabetycznie.
 */
export async function resolvePreviewBarber(): Promise<{ id: string; name: string } | null> {
    const jar = await cookies();
    const remembered = jar.get(PREVIEW_BARBER_COOKIE)?.value;
    if (remembered) {
        const row = await prisma.barber.findFirst({ where: { id: remembered, isActive: true }, select: { id: true, name: true } });
        if (row) return row;
    }
    return prisma.barber.findFirst({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}
