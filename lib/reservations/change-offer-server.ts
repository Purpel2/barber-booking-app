import "server-only";
import { createHash, randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Token w linku (base64url, 192 bity) i jego skrót w bazie. */
export const hashOfferToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Ścieżka strony propozycji zmiany terminu dla tokenu. */
export const offerPath = (token: string) => `/wizyta/${token}`;

type Db = Prisma.TransactionClient | typeof prisma;

/** Nowa propozycja; poprzednie otwarte propozycje tej wizyty wygasają (ważny jest zawsze najnowszy link). */
export async function createChangeOffer(params: { reservationId: string; reason: string; createdById: string | null }, db: Db = prisma): Promise<{ token: string; path: string } | null> {
    const r = await db.reservation.findUnique({ where: { id: params.reservationId }, select: { id: true, startTime: true, barberId: true } });
    if (!r) return null;
    const token = randomBytes(24).toString("base64url");
    await db.reservationChangeOffer.updateMany({ where: { reservationId: r.id, status: "OPEN" }, data: { status: "SUPERSEDED", resolvedAt: new Date() } });
    await db.reservationChangeOffer.create({
        data: {
            reservationId: r.id,
            tokenHash: hashOfferToken(token),
            reason: params.reason.slice(0, 300),
            snapshotStartTime: r.startTime,
            snapshotBarberId: r.barberId,
            expiresAt: r.startTime,
            createdById: params.createdById,
        },
    });
    return { token, path: offerPath(token) };
}

/** Recepcja zmieniła lub odwołała wizytę – otwarte linki dla klienta przestają działać. */
export async function supersedeChangeOffers(reservationId: string, db: Db = prisma): Promise<number> {
    const res = await db.reservationChangeOffer.updateMany({ where: { reservationId, status: "OPEN" }, data: { status: "SUPERSEDED", resolvedAt: new Date() } });
    return res.count;
}
