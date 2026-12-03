import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface StaffInvitation {
    id: string;
    token: string;
    email: string;
    roleId: string;
    roleName: string;
    createdAt: string;
    expiresAt: string;
    status: "PENDING" | "ACCEPTED" | "REVOKED";
    inviteLink: string;
}

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type InvitationRow = Awaited<ReturnType<typeof prisma.staffInvitation.findFirst>>;

function toInvitation(row: NonNullable<InvitationRow>): StaffInvitation {
    return {
        id: row.id,
        token: row.token,
        email: row.email,
        roleId: row.roleId,
        roleName: row.roleName ?? "",
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        status: (["PENDING", "ACCEPTED", "REVOKED"].includes(row.status) ? row.status : "PENDING") as StaffInvitation["status"],
        inviteLink: row.inviteLink ?? "",
    };
}

/** Ostatnie zaproszenia (najnowsze pierwsze). */
export async function getStaffInvitations(): Promise<StaffInvitation[]> {
    const rows = await prisma.staffInvitation.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return rows.map(toInvitation);
}

/** Unieważnia oczekujące zaproszenie; false gdy już wykorzystane. */
export async function revokeStaffInvitation(inviteId: string): Promise<boolean> {
    const res = await prisma.staffInvitation.updateMany({ where: { id: inviteId, status: "PENDING" }, data: { status: "REVOKED" } });
    return res.count > 0;
}

/** Tworzy zaproszenie (7 dni) i unieważnia poprzednie oczekujące na ten adres. */
export async function createStaffInvitation({
    email,
    roleId,
    roleName,
    origin = "http://localhost:3000",
}: {
    email: string;
    roleId: string;
    roleName: string;
    origin?: string;
}): Promise<StaffInvitation> {
    const normalizedEmail = email.trim().toLowerCase();
    const token = crypto.randomBytes(24).toString("hex");
    const inviteLink = `${origin}/register?invite=${token}&email=${encodeURIComponent(normalizedEmail)}`;

    const [, created] = await prisma.$transaction([
        prisma.staffInvitation.updateMany({
            where: { email: normalizedEmail, status: "PENDING" },
            data: { status: "REVOKED" },
        }),
        prisma.staffInvitation.create({
            data: {
                token,
                email: normalizedEmail,
                roleId,
                roleName,
                inviteLink,
                expiresAt: new Date(Date.now() + INVITE_TTL_MS),
                status: "PENDING",
            },
        }),
    ]);
    return toInvitation(created);
}

/**
 * Konsumuje zaproszenie przy rejestracji. Wymaga tokenu z linku — sam adres e-mail nie wystarcza
 * (inaczej każdy rejestrujący się na zaproszony adres dostawałby rolę bez linku).
 */
export async function consumeStaffInvitation(
    email: string,
    token?: string | null,
    db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<StaffInvitation | null> {
    if (!token) return null;
    const normalizedEmail = email.trim().toLowerCase();

    const invite = await db.staffInvitation.findFirst({
        where: { email: normalizedEmail, token, status: "PENDING", expiresAt: { gt: new Date() } },
    });
    if (!invite) return null;

    const res = await db.staffInvitation.updateMany({
        where: { id: invite.id, status: "PENDING" },
        data: { status: "ACCEPTED" },
    });
    return res.count > 0 ? toInvitation({ ...invite, status: "ACCEPTED" }) : null;
}
