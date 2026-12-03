import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Alert finansowy dla personelu: administratorzy + pracownicy z uprawnieniem ISSUE_REFUNDS
 * (rola albo uprawnienie indywidualne). Kanał in-app.
 */
export async function notifyFinanceStaff(
    db: PrismaClient | Prisma.TransactionClient,
    alert: { title: string; message: string; linkUrl?: string }
): Promise<number> {
    const recipients = await db.user.findMany({
        where: {
            isArchived: false,
            OR: [
                { role: "ADMIN" },
                {
                    role: "STAFF",
                    OR: [{ customPermissions: { has: "ISSUE_REFUNDS" } }, { staffRole: { permissions: { has: "ISSUE_REFUNDS" } } }],
                },
            ],
        },
        select: { id: true },
    });
    if (recipients.length === 0) return 0;
    await db.notification.createMany({
        data: recipients.map((r) => ({
            userId: r.id,
            title: alert.title,
            message: alert.message,
            type: "ANNOUNCEMENT" as const,
            linkUrl: alert.linkUrl ?? "/admin/transactions",
        })),
    });
    return recipients.length;
}

/** Alert systemowy dla administratorów (np. operacje wymagające ręcznej interwencji). */
export async function notifyAdmins(
    db: PrismaClient | Prisma.TransactionClient,
    alert: { title: string; message: string; linkUrl?: string }
): Promise<number> {
    const admins = await db.user.findMany({ where: { role: "ADMIN", isArchived: false }, select: { id: true } });
    if (admins.length === 0) return 0;
    await db.notification.createMany({
        data: admins.map((a) => ({ userId: a.id, title: alert.title, message: alert.message, type: "ANNOUNCEMENT" as const, linkUrl: alert.linkUrl ?? "/admin" })),
    });
    return admins.length;
}
