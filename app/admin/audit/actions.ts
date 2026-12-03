"use server";

import { auditCategoryWhere, isAuditCategoryId } from "@/lib/admin/audit-categories";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { auditLabelKey, resolveAuditEntityLabels } from "@/lib/admin/audit-entity-labels";
import type { Prisma } from "@prisma/client";
import { addDaysToDayKey, warsawDayStart } from "@/lib/admin/warsaw-range";

export interface AuditLogItem {
    id: string;
    action: string;
    entity: string;
    entityId?: string | null;
    entityLabel?: string | null;
    reason?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    createdAt: string;
    oldValues?: unknown;
    newValues?: unknown;
    user?: {
        id: string;
        fullName: string;
        email: string | null;
        role: string;
        avatarUrl?: string | null;
    } | null;
}

export interface GetAuditLogsParams {
    category?: string;
    action?: string;
    entity?: string;
    search?: string;
    actorId?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pobiera wpisy dziennika zdarzeń (AuditLog) z filtrami.
 * Wymaga uprawnienia MANAGE_SETTINGS lub roli administratora.
 */
export async function getAdminAuditLogs(params?: GetAuditLogsParams): Promise<{
    logs: AuditLogItem[];
    totalCount: number;
}> {
    await assertPermission("MANAGE_SETTINGS");

    const limit = Math.min(params?.limit ?? 50, 100);
    const offset = Math.max(params?.offset ?? 0, 0);

    const where: Prisma.AuditLogWhereInput = {};

    if (params?.action && params.action !== "ALL") {
        where.action = params.action;
    }
    if (params?.category && params.category !== "ALL" && isAuditCategoryId(params.category)) {
        where.AND = auditCategoryWhere(params.category).AND;
    }

    if (params?.entity && params.entity !== "ALL") {
        where.entity = params.entity;
    }

    if (params?.actorId && params.actorId !== "ALL") {
        where.userId = params.actorId === "SYSTEM" ? null : params.actorId;
    }

    const from = params?.from && DAY_KEY.test(params.from) ? params.from : null;
    const to = params?.to && DAY_KEY.test(params.to) ? params.to : null;
    if (from || to) {
        where.createdAt = {
            ...(from ? { gte: warsawDayStart(from) } : {}),
            ...(to ? { lt: warsawDayStart(addDaysToDayKey(to, 1)) } : {}),
        };
    }

    if (params?.search && params.search.trim().length > 0) {
        const query = params.search.trim();
        where.OR = [
            { reason: { contains: query, mode: "insensitive" } },
            { entityId: { contains: query, mode: "insensitive" } },
            { action: { contains: query, mode: "insensitive" } },
            {
                user: {
                    OR: [
                        { fullName: { contains: query, mode: "insensitive" } },
                        { email: { contains: query, mode: "insensitive" } },
                    ],
                },
            },
        ];
    }

    const [logs, totalCount] = await Promise.all([
        prisma.auditLog.findMany({
            where,
            include: {
                user: {
                    select: {
                        id: true,
                        fullName: true,
                        email: true,
                        role: true,
                        avatarUrl: true,
                    },
                },
            },
            orderBy: { createdAt: "desc" },
            take: limit,
            skip: offset,
        }),
        prisma.auditLog.count({ where }),
    ]);

    const labels = await resolveAuditEntityLabels(logs);
    return {
        logs: logs.map((l) => ({
            id: l.id,
            action: l.action,
            entity: l.entity,
            entityId: l.entityId,
            entityLabel: l.entityId ? labels.get(auditLabelKey(l.entity, l.entityId)) ?? null : null,
            reason: l.reason,
            ipAddress: l.ipAddress,
            userAgent: l.userAgent,
            createdAt: l.createdAt.toISOString(),
            oldValues: l.oldValues,
            newValues: l.newValues,
            user: l.user,
        })),
        totalCount,
    };
}

/** Operatorzy występujący w dzienniku (filtr "Kto"). */
export async function getAuditActorsAction(): Promise<{ id: string; fullName: string; role: string }[]> {
    await assertPermission("MANAGE_SETTINGS");
    const grouped = await prisma.auditLog.groupBy({ by: ["userId"], where: { userId: { not: null } }, _count: { _all: true } });
    const ids = grouped.map((g) => g.userId).filter((x): x is string => Boolean(x));
    if (!ids.length) return [];
    const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, role: true }, orderBy: { fullName: "asc" } });
    return users.map((u) => ({ id: u.id, fullName: u.fullName || "Bez nazwy", role: u.role }));
}
