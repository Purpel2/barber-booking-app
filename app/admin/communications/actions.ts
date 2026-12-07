"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import {
    translateAudienceFilterToPrisma,
} from "@/lib/admin/audience-filters";
import type { FilterGroup } from "@/lib/admin/filter-translator";

export interface ContactInquiryItem {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
    subject: string;
    message: string;
    reply?: string | null;
    status: string;
    createdAt: string;
}

export interface AffectedAppointment {
    id: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    paymentMethod: string;
    paymentStatus: string;
    customerName: string;
    customerEmail: string | null;
    customerPhone: string;
    customerAvatarUrl?: string | null;
    serviceNames: string;
}

import {
    loadReminderRules,
    saveReminderRules,
    validateReminderRules,
    type AutomatedReminderRules,
} from "@/lib/notifications/reminder-rules";
export type { AutomatedReminderRules } from "@/lib/notifications/reminder-rules";

export interface DeliveryLogItem {
    id: string;
    campaignId?: string | null;
    campaignTitle?: string | null;
    referenceId?: string | null;
    userId?: string | null;
    userName?: string | null;
    channel: string;
    recipient: string;
    status: string;
    error?: string | null;
    sentAt: string;
}

export interface SegmentItem {
    id: string;
    name: string;
    description?: string | null;
    filterJson: unknown;
    createdAt: string;
}

export interface CommunicationsData {
    inquiries: ContactInquiryItem[];
    barbers: { id: string; name: string; role: string | null }[];
    totalUsersCount: number;
    vipUsersCount: number;
    reminderRules: AutomatedReminderRules;
    templates: CustomCommunicationTemplate[];
    segments: SegmentItem[];
    initialDeliveryLogs: DeliveryLogItem[];
    totalDeliveryLogsCount: number;
}

/** Reguły przypomnień z tabeli ReminderRuleSet dla panelu (wymaga MANAGE_COMMUNICATIONS; cron używa loadReminderRules). */
export async function getNotificationRules(): Promise<AutomatedReminderRules> {
    await assertPermission("MANAGE_COMMUNICATIONS");
    return loadReminderRules();
}

/** Zapisuje reguły automatycznych przypomnień po walidacji; zmiana trafia do dziennika zdarzeń. */
export async function updateNotificationRules(rules: AutomatedReminderRules) {
    const actor = await assertPermission("MANAGE_COMMUNICATIONS");
    const invalid = validateReminderRules(rules);
    if (invalid) return { error: invalid };
    try {
        const before = await loadReminderRules();
        const saved = await saveReminderRules(rules);
        await recordAuditLog({ userId: actor.id, action: "REMINDER_RULES_UPDATED", entity: "ReminderRuleSet", entityId: "default", oldValues: before, newValues: saved });
        revalidatePath("/admin/communications");
        return { success: true };
    } catch (error) {
        console.error("Błąd zapisu reguł powiadomień:", error);
        return { error: "Nie udało się zapisać reguł powiadomień." };
    }
}

/**
 * Pobiera dane do centrum komunikacji z klientami.
 */
export async function getCommunicationsData(): Promise<CommunicationsData> {
    await assertPermission("MANAGE_COMMUNICATIONS");

    const [
        inquiries,
        barbers,
        totalUsersCount,
        vipUsersCount,
        reminderRules,
        templates,
        segments,
        rawLogs,
        totalDeliveryLogsCount,
    ] = await Promise.all([
        prisma.contactInquiry.findMany({
            orderBy: { createdAt: "desc" },
            take: 50,
        }),
        prisma.barber.findMany({
            where: { isActive: true },
            select: { id: true, name: true, role: true },
            orderBy: { name: "asc" },
        }),
        prisma.user.count({ where: { isArchived: false } }),
        prisma.userSubscription.count({
            where: {
                status: "ACTIVE",
                expiresAt: { gt: new Date() },
            },
        }),
        loadReminderRules(),
        getCustomTemplates(),
        prisma.segment.findMany({
            orderBy: { name: "asc" },
        }),
        prisma.notificationDeliveryLog.findMany({
            orderBy: { sentAt: "desc" },
            take: 25,
            include: { campaign: { select: { title: true } } },
        }),
        prisma.notificationDeliveryLog.count(),
    ]);

    const userIds = Array.from(new Set(rawLogs.map((l) => l.userId).filter(Boolean) as string[]));
    const userMap = new Map<string, string>();
    if (userIds.length > 0) {
        const users = await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, fullName: true },
        });
        users.forEach((u) => userMap.set(u.id, u.fullName));
    }

    const initialDeliveryLogs: DeliveryLogItem[] = rawLogs.map((l) => ({
        id: l.id,
        campaignId: l.campaignId,
        campaignTitle: l.campaign?.title || null,
        referenceId: l.referenceId,
        userId: l.userId,
        userName: l.userId ? userMap.get(l.userId) || null : null,
        channel: l.channel,
        recipient: l.recipient,
        status: l.status,
        error: l.error,
        sentAt: l.sentAt.toISOString(),
    }));

    return {
        inquiries: inquiries.map((i) => ({
            id: i.id,
            name: i.name,
            email: i.email,
            phone: i.phone,
            subject: i.subject,
            message: i.message,
            reply: i.reply,
            status: i.status,
            createdAt: i.createdAt.toISOString(),
        })),
        barbers,
        totalUsersCount,
        vipUsersCount,
        reminderRules,
        templates,
        segments: segments.map((s) => ({
            id: s.id,
            name: s.name,
            description: s.description,
            filterJson: s.filterJson,
            createdAt: s.createdAt.toISOString(),
        })),
        initialDeliveryLogs,
        totalDeliveryLogsCount,
    };
}

import { getCustomTemplates, type CustomCommunicationTemplate } from "@/lib/communication-templates";

/**
 * Wyszukuje rezerwacje dotknięte nagłą nieobecnością fryzjera w danym dniu.
 */
export async function findAffectedAppointments(barberId: string, dateStr: string): Promise<AffectedAppointment[]> {
    await assertPermission("MANAGE_COMMUNICATIONS");

    const [y, m, d] = dateStr.split("-").map(Number);
    const startOfDay = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    const endOfDay = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));

    const reservations = await prisma.reservation.findMany({
        where: {
            barberId,
            startTime: {
                gte: startOfDay,
                lte: endOfDay,
            },
            status: { not: "CANCELLED" },
        },
        include: {
            user: { select: { fullName: true, email: true, phonePrefix: true, phoneBody: true, avatarUrl: true } },
            services: { include: { service: { select: { name: true } } } },
        },
        orderBy: { startTime: "asc" },
    });

    return reservations.map((r) => ({
        id: r.id,
        startTime: r.startTime.toISOString(),
        endTime: r.endTime.toISOString(),
        totalPrice: Number(r.totalPrice),
        paymentMethod: r.paymentMethod,
        paymentStatus: r.paymentStatus,
        customerName: r.user.fullName || "Klient Salonu",
        customerEmail: r.user.email,
        customerPhone: `${r.user.phonePrefix || "+48"} ${r.user.phoneBody || ""}`.trim(),
        customerAvatarUrl: r.user.avatarUrl,
        serviceNames: r.services.map((s) => s.service.name).join(", "),
    }));
}

/**
 * Rozsyła awaryjny alert o nagłej nieobecności fryzjera (wolne na żądanie)
 * z 24h oknem na przełożenie wizyty lub automatyczny zwrot środków.
 */
export async function sendEmergencyAbsenceAlert(barberId: string, dateStr: string, customNotice?: string) {
    await assertPermission("MANAGE_COMMUNICATIONS");

    const [y, m, d] = dateStr.split("-").map(Number);
    const startOfDay = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    const endOfDay = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));

    const [barber, reservations] = await Promise.all([
        prisma.barber.findUnique({ where: { id: barberId }, select: { name: true } }),
        prisma.reservation.findMany({
            where: {
                barberId,
                startTime: {
                    gte: startOfDay,
                    lte: endOfDay,
                },
                status: { not: "CANCELLED" },
            },
            include: { user: { select: { id: true, email: true, fullName: true } } },
        }),
    ]);

    if (!barber) return { error: "Nie znaleziono fryzjera w bazie salonu." };
    if (reservations.length === 0) return { error: "Brak zaplanowanych rezerwacji dla tego barbera w wybranym dniu." };

    const barberName = barber.name;
    const defaultMsg = `Pilna informacja: Z przyczyn losowych Twój barber (${barberName}) nie będzie mógł zrealizować wizyty w dniu ${dateStr}. Masz 24h na wybranie innego dogodnego terminu w swoim profilu lub otrzymasz 100% natychmiastowego zwrotu płatności. Przepraszamy za niedogodności!`;

    const finalMsg = customNotice?.trim() || defaultMsg;

    await prisma.barberDayOverride.upsert({
        where: {
            barberId_date: {
                barberId,
                date: dateStr,
            },
        },
        update: { isWorking: false },
        create: {
            barberId,
            date: dateStr,
            startMinute: 480,
            endMinute: 960,
            isWorking: false,
        },
    });

    const notificationPromises = reservations.map((r) =>
        prisma.notification.create({
            data: {
                userId: r.user.id,
                title: `Odwołanie terminu: ${barberName} nieobecny (${dateStr})`,
                message: finalMsg,
                type: "SCHEDULE_CHANGE",
                linkUrl: "/profile",
            },
        })
    );

    await Promise.all(notificationPromises);

    revalidatePath("/admin/calendar");
    revalidatePath("/admin/communications");
    revalidatePath("/reservations");

    return {
        success: true,
        notifiedCount: reservations.length,
        barberName,
    };
}

/**
 * Uruchamia ręcznie cron przypomnień o wizytach z poziomu panelu administratora.
 */
export async function triggerRemindersCronAction(options?: { forceAll?: boolean }) {
    await assertPermission("MANAGE_COMMUNICATIONS");
    try {
        const { processAppointmentReminders } = await import("@/lib/cron/reminders");
        const result = await processAppointmentReminders({ forceAll: options?.forceAll ?? false });
        revalidatePath("/admin/communications");
        return { success: true, result };
    } catch (err: unknown) {
        console.error("Błąd triggerRemindersCronAction:", err);
        return { error: "Wystąpił błąd podczas uruchamiania crona przypomnień." };
    }
}

/**
 * Zapisuje lub aktualizuje segment odbiorców.
 */
export async function saveSegmentAction(data: {
    id?: string;
    name: string;
    description?: string;
    filterJson: unknown;
}) {
    await assertPermission("MANAGE_COMMUNICATIONS");

    if (!data.name || !data.name.trim()) {
        return { error: "Nazwa segmentu jest wymagana!" };
    }

    try {
        const segment = await prisma.segment.upsert({
            where: { name: data.name.trim() },
            update: {
                description: data.description?.trim() || null,
                filterJson: data.filterJson as Prisma.InputJsonValue,
            },
            create: {
                name: data.name.trim(),
                description: data.description?.trim() || null,
                filterJson: data.filterJson as Prisma.InputJsonValue,
            },
        });

        await recordAuditLog({
            action: "SEGMENT_SAVED",
            entity: "Segment",
            entityId: segment.id,
            newValues: { name: segment.name, description: segment.description },
        });

        revalidatePath("/admin/communications");
        return {
            success: true,
            segment: {
                id: segment.id,
                name: segment.name,
                description: segment.description,
                filterJson: segment.filterJson,
                createdAt: segment.createdAt.toISOString(),
            },
        };
    } catch (err: unknown) {
        console.error("Błąd saveSegmentAction:", err);
        return { error: "Nie udało się zapisać segmentu odbiorców." };
    }
}

/**
 * Usuwa zdefiniowany segment odbiorców.
 */
export async function deleteSegmentAction(segmentId: string) {
    await assertPermission("MANAGE_COMMUNICATIONS");
    try {
        await prisma.segment.delete({ where: { id: segmentId } });
        await recordAuditLog({
            action: "SEGMENT_DELETED",
            entity: "Segment",
            entityId: segmentId,
        });
        revalidatePath("/admin/communications");
        return { success: true };
    } catch (err: unknown) {
        console.error("Błąd deleteSegmentAction:", err);
        return { error: "Nie udało się usunąć segmentu." };
    }
}

/**
 * Przelicza w czasie rzeczywistym wielkość segmentu odbiorców i zwraca próbkę pasujących kont.
 */
export async function previewSegmentAudienceAction(filterJson: unknown) {
    await assertPermission("MANAGE_COMMUNICATIONS");
    try {
        const barbers = await prisma.barber.findMany({
            where: { isActive: true },
            select: { id: true, name: true },
        });
        const wherePrisma = translateAudienceFilterToPrisma(filterJson as FilterGroup, barbers);

        const [count, samples] = await Promise.all([
            prisma.user.count({ where: wherePrisma as Prisma.UserWhereInput }),
            prisma.user.findMany({
                where: wherePrisma as Prisma.UserWhereInput,
                select: {
                    id: true,
                    fullName: true,
                    email: true,
                    phonePrefix: true,
                    phoneBody: true,
                    noShowCount: true,
                },
                take: 5,
                orderBy: { createdAt: "desc" },
            }),
        ]);

        return {
            success: true,
            count,
            samples: samples.map((s) => ({
                id: s.id,
                fullName: s.fullName,
                email: s.email,
                phone: s.phoneBody ? `${s.phonePrefix || "+48"} ${s.phoneBody}` : "-",
                noShowCount: s.noShowCount,
            })),
        };
    } catch (err: unknown) {
        console.error("Błąd previewSegmentAudienceAction:", err);
        return { error: "Błąd podczas przeliczania wielkości segmentu." };
    }
}

/**
 * Pobiera logi doręczeń powiadomień z paginacją, filtrowaniem po kanale i statusie oraz wyszukiwarką.
 */
export async function getDeliveryLogsAction(params: {
    page?: number;
    limit?: number;
    channel?: string;
    status?: string;
    search?: string;
}) {
    await assertPermission("MANAGE_COMMUNICATIONS");

    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(5, params.limit || 25));
    const skip = (page - 1) * limit;

    const where: Prisma.NotificationDeliveryLogWhereInput = {};

    if (params.channel && params.channel !== "ALL") {
        where.channel = { startsWith: params.channel };
    }

    if (params.status && params.status !== "ALL") {
        where.status = params.status;
    }

    if (params.search && params.search.trim()) {
        const query = params.search.trim();
        where.OR = [
            { recipient: { contains: query, mode: "insensitive" } },
            { campaign: { title: { contains: query, mode: "insensitive" } } },
            { error: { contains: query, mode: "insensitive" } },
        ];
    }

    try {
        const [totalCount, logs] = await Promise.all([
            prisma.notificationDeliveryLog.count({ where }),
            prisma.notificationDeliveryLog.findMany({
                where,
                include: { campaign: { select: { title: true } } },
                orderBy: { sentAt: "desc" },
                skip,
                take: limit,
            }),
        ]);

        const uniqueUserIds = Array.from(
            new Set(logs.map((l) => l.userId).filter(Boolean) as string[])
        );

        const usersMap = new Map<string, string>();
        if (uniqueUserIds.length > 0) {
            const users = await prisma.user.findMany({
                where: { id: { in: uniqueUserIds } },
                select: { id: true, fullName: true },
            });
            users.forEach((u) => usersMap.set(u.id, u.fullName));
        }

        const items: DeliveryLogItem[] = logs.map((l) => ({
            id: l.id,
            campaignId: l.campaignId,
            campaignTitle: l.campaign?.title || null,
            referenceId: l.referenceId,
            userId: l.userId,
            userName: l.userId ? usersMap.get(l.userId) || null : null,
            channel: l.channel,
            recipient: l.recipient,
            status: l.status,
            error: l.error,
            sentAt: l.sentAt.toISOString(),
        }));

        return {
            success: true,
            logs: items,
            totalCount,
            page,
            totalPages: Math.ceil(totalCount / limit),
        };
    } catch (err: unknown) {
        console.error("Błąd getDeliveryLogsAction:", err);
        return { error: "Nie udało się pobrać dziennika doręczeń." };
    }
}
