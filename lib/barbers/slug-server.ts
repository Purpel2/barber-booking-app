import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { firstFreeSlug, slugifyBarberName } from "./slug";

type Db = Prisma.TransactionClient | typeof prisma;

/** Wolny slug dla nowego barbera (albo dla zmiany sluga z pominięciem samego siebie). */
export async function uniqueBarberSlug(nameOrSlug: string, db: Db = prisma, excludeBarberId?: string): Promise<string> {
    return firstFreeSlug(slugifyBarberName(nameOrSlug), async (slug) => {
        const hit = await db.barber.findUnique({ where: { slug }, select: { id: true } });
        return Boolean(hit && hit.id !== excludeBarberId);
    });
}

/**
 * Barber z parametru adresu: slug (nowe linki) albo id (stare linki, przekierowania z maili).
 * Zwraca id albo null.
 */
export async function resolveBarberParam(param: string | null | undefined, onlyActive = true): Promise<string | null> {
    const v = param?.trim();
    if (!v) return null;
    const hit = await prisma.barber.findFirst({
        where: { OR: [{ slug: v.toLowerCase() }, { id: v }], ...(onlyActive ? { isActive: true } : {}) },
        select: { id: true },
    });
    return hit?.id ?? null;
}
