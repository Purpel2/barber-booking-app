"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission, hasPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import type { ClientCutProfileView } from "@/lib/clients/cut-profile";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { directMessageEmailHtml } from "@/lib/notifications/email-layout";
import {
    fetchClientGdprDataPackage,
    generatePrintableGdprHtml,
    executeAnonymizeUserAccount,
} from "@/lib/admin/gdpr-tools";
import { evaluateNoShowState, checkAndCleanExpiredNoShowForUser } from "@/lib/reservations/no-show";
import { computeRetention, type RetentionInfo } from "@/lib/clients/retention";
import { deliveryStatusOf } from "@/lib/notifications/dispatch-status";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { deleteSupabaseAuthUser } from "@/lib/auth/auth-user-deletion";
import { notifyUser } from "@/lib/notifications/notify-user";

export interface AdminUserListItem {
    id: string;
    fullName: string;
    email: string | null;
    phone: string;
    avatarUrl?: string | null;
    role: string;
    isStaff: boolean;
    staffRoleId?: string | null;
    staffRoleName?: string | null;
    staffRoleColor?: string | null;
    noShowCount: number;
    noShowBypass: boolean;
    lastNoShowAt?: string | null;
    noShowDaysRemaining?: number | null;
    isNoShowExpired?: boolean;
    isBlocked: boolean;
    isArchived: boolean;
    deletedAt?: string | null;
    createdAt: string;
    isVip: boolean;
    totalVisits: number;
    /** Obrót klienta; null bez uprawnienia „Finanse”. */
    totalSpent: number | null;
    lastVisitAt: string | null;
    lastBarberName: string | null;
    nextVisitAt: string | null;
    usualGapDays: number | null;
    daysSinceLastVisit: number | null;
    isDueForRebook: boolean;
}

/** Limit ostrzeżeń za nieobecność z ustawień salonu. */
export async function getNoShowLimit(): Promise<number> {
    await assertPermission("VIEW_CUSTOMERS");
    const settings = await prisma.salonSettings.findUnique({ where: { id: "default" }, select: { maxNoShowStrikes: true } });
    return settings?.maxNoShowStrikes ?? 3;
}

/**
 * Pobiera listę wszystkich kont (klienci i personel) z historią No-Show i wskaźnikami.
 * Suma wydatków klienta jest tylko dla osób z VIEW_FINANCES (pozostali dostają null).
 */
export async function getAdminUsers(): Promise<AdminUserListItem[]> {
    const viewer = await assertPermission("VIEW_CUSTOMERS");
    const canViewFinances = hasPermission(viewer, "VIEW_FINANCES");

    const now = new Date();
    const users = await prisma.user.findMany({
        include: {
            staffRole: {
                select: { id: true, name: true, color: true },
            },
            subscriptions: {
                where: {
                    status: "ACTIVE",
                    expiresAt: { gt: new Date() },
                },
                select: { id: true },
                take: 1,
            },
            reservations: {
                select: { totalPrice: true, status: true, startTime: true, barber: { select: { name: true } } },
                orderBy: { startTime: "desc" },
            },
            transactions: {
                select: { totalAmount: true },
            },
        },
        orderBy: [{ isBlocked: "desc" }, { noShowCount: "desc" }, { createdAt: "desc" }],
    });

    return users.map((u) => {
        const phone = `${u.phonePrefix || "+48"} ${u.phoneBody || ""}`.trim();
        const isVip = Boolean(u.subscriptions && u.subscriptions.length > 0);
        const confirmedReservations = u.reservations.filter((r) => r.status === "CONFIRMED" || r.status === "COMPLETED");
        const totalVisits = confirmedReservations.length;

        const reservationSpent = confirmedReservations.reduce((acc, r) => acc + Number(r.totalPrice), 0);
        const transactionSpent = u.transactions.reduce((acc, t) => acc + Number(t.totalAmount), 0);
        const totalSpent = transactionSpent > 0 ? transactionSpent : reservationSpent;

        const completed = u.reservations.filter((r) => r.status === "COMPLETED" && r.startTime <= now);
        const upcoming = u.reservations.filter((r) => r.status === "CONFIRMED" && r.startTime > now);
        const retention = computeRetention(completed.map((r) => r.startTime), upcoming.map((r) => r.startTime), now);

        return {
            id: u.id,
            fullName: u.fullName || "Klient Salonu",
            email: u.email,
            phone,
            avatarUrl: u.avatarUrl,
            role: u.role,
            isStaff: u.role !== "USER",
            staffRoleId: u.staffRole?.id || null,
            staffRoleName: u.staffRole?.name || null,
            staffRoleColor: u.staffRole?.color || null,
            noShowCount: u.noShowCount,
            noShowBypass: u.noShowBypass,
            isBlocked: u.isBlocked,
            isArchived: u.isArchived,
            deletedAt: u.deletedAt ? u.deletedAt.toISOString() : null,
            createdAt: u.createdAt.toISOString(),
            isVip,
            totalVisits,
            totalSpent: canViewFinances ? Math.round(totalSpent * 100) / 100 : null,
            lastVisitAt: retention.lastVisitAt,
            lastBarberName: completed[0]?.barber?.name ?? null,
            nextVisitAt: retention.nextVisitAt,
            usualGapDays: retention.usualGapDays,
            daysSinceLastVisit: retention.daysSinceLastVisit,
            isDueForRebook: retention.isDueForRebook && !u.isArchived && !u.isBlocked,
        };
    });
}

/**
 * Wiadomość do klienta: zawsze w aplikacji (dzwonek),
 * opcjonalnie e-mail. Wiadomość serwisowa 1:1 – nie wymaga zgody marketingowej,
 * ale jest blokowana po rezygnacji klienta z komunikacji (opt-out).
 */
export async function sendClientMessageAction(input: {
    userId: string;
    title: string;
    message: string;
    email?: boolean;
}): Promise<{ error?: string; success?: boolean; delivered?: { inApp: boolean; email: boolean | null } }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const title = input.title.trim();
    const message = input.message.trim();
    if (!title || !message) return { error: "Tytuł i treść wiadomości są wymagane." };

    const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { id: true, email: true, isArchived: true, marketingOptOutAt: true },
    });
    if (!user || user.isArchived) return { error: "Nie znaleziono aktywnego konta klienta." };
    const optedOut = Boolean(user.marketingOptOutAt);
    if (input.email && optedOut) {
        return { error: "Klient zrezygnował z wiadomości e-mail. Wyślij tylko w aplikacji albo zadzwoń." };
    }

    await prisma.notification.create({ data: { userId: user.id, title, message, type: "MESSAGE", linkUrl: "/profile/notifications" } });

    const delivered: { inApp: boolean; email: boolean | null } = { inApp: true, email: null };
    const logs: { userId: string; channel: string; recipient: string; status: string; error?: string; providerMessageId?: string | null; metadata: object }[] = [];

    if (input.email) {
        if (!user.email) return { error: "Wiadomość w aplikacji wysłana, ale klient nie ma adresu e-mail." };
        const salon = await getPublicSalonProfile().catch(() => null);
        const res = await sendEmail({
            to: user.email,
            subject: title,
            replyTo: salon?.email || undefined,
            text: `${message}\n\n– ${salon?.name ?? "Fresh Cut Barbershop"}\nOdpowiedz na tę wiadomość, aby skontaktować się z salonem${salon?.email ? ` (${salon.email})` : ""}.`,
            html: directMessageEmailHtml({ heading: title, body: message, salon }),
        });
        delivered.email = res.success;
        logs.push({ userId: user.id, channel: "EMAIL", recipient: user.email, status: deliveryStatusOf(res), error: res.error, providerMessageId: res.messageId, metadata: { kind: "DIRECT_MESSAGE", by: admin.id } });
    }
    if (logs.length) await prisma.notificationDeliveryLog.createMany({ data: logs });
    await recordAuditLog({ userId: admin.id, action: "CLIENT_MESSAGE_SENT", entity: "User", entityId: user.id, newValues: { title, email: Boolean(input.email) } });

    revalidatePath(`/admin/users/${user.id}`);
    if (delivered.email === false) {
        return { error: "Wiadomość w aplikacji wysłana, ale e-mail nie dotarł – sprawdź log doręczeń.", delivered };
    }
    return { success: true, delivered };
}

/**
 * Zgody marketingowe zebrane w salonie (np. ustnie / na formularzu). Źródło: SALON, zapis w AuditLog.
 * Ponowne wyrażenie zgody czyści rezygnację (opt-out).
 */
export async function updateClientMarketingConsentAction(userId: string, consent: { email: boolean }) {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, marketingEmailConsent: true, marketingOptOutAt: true, isArchived: true },
    });
    if (!user || user.isArchived) return { error: "Nie znaleziono aktywnego konta klienta." };

    const granting = consent.email;
    const now = new Date();
    await prisma.user.update({
        where: { id: userId },
        data: {
            marketingEmailConsent: consent.email,
            ...(granting ? { marketingConsentAt: now, marketingConsentSource: "SALON", marketingOptOutAt: null } : {}),
        },
    });
    await recordAuditLog({
        userId: admin.id,
        action: "MARKETING_CONSENT_UPDATED",
        entity: "User",
        entityId: userId,
        oldValues: { email: user.marketingEmailConsent, optOutAt: user.marketingOptOutAt?.toISOString() ?? null },
        newValues: { email: consent.email, source: "SALON" },
    });
    revalidatePath(`/admin/users/${userId}`);
    return { success: true, consentAt: granting ? now.toISOString() : null, optOutAt: granting ? null : user.marketingOptOutAt?.toISOString() ?? null };
}

/**
 * Ręcznie blokuje lub odblokowuje konto klienta.
 */
export async function toggleBlockUser(userId: string) {
    const admin = await assertPermission("MANAGE_NO_SHOW");

    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { isBlocked: true, fullName: true, role: true },
        });

        if (!user) return { error: "Nie znaleziono użytkownika." };
        if (user.role !== "USER") return { error: "Konta personelu zarządzasz w zakładce Zespół." };

        const newBlockedState = !user.isBlocked;

        await prisma.$transaction(async (tx) => {
            await tx.user.update({ where: { id: userId }, data: { isBlocked: newBlockedState } });
            await recordAuditLog({
                tx,
                userId: admin.id,
                action: newBlockedState ? "USER_BLOCKED" : "USER_UNBLOCKED",
                entity: "User",
                entityId: userId,
                oldValues: { isBlocked: user.isBlocked },
                newValues: { isBlocked: newBlockedState },
                reason: `${newBlockedState ? "Ręczna blokada" : "Ręczne odblokowanie"} konta: ${user.fullName}`,
            });
        });

        if (!newBlockedState) {
            await notifyUser(userId, {
                title: "Konto odblokowane",
                message: "Salon odblokował Twoje konto. Możesz znowu rezerwować wizyty online.",
                type: "ANNOUNCEMENT",
                linkUrl: "/reservations",
            });
        }
        revalidatePath("/admin/users");
        return { success: true, isBlocked: newBlockedState };
    } catch (error) {
        console.error("Błąd podczas zmiany blokady konta:", error);
        return { error: "Wystąpił błąd serwera." };
    }
}

/**
 * Archiwizacja konta (soft delete, RODO).
 * Zachowuje powiązania finansowe i historię wizyt w raportach salonu.
 */
export async function archiveUserAccount(userId: string) {
    await assertPermission("MANAGE_STAFF");

    try {
        const target = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
        if (!target) return { error: "Nie znaleziono użytkownika." };
        if (target.role !== "USER") return { error: "Konta personelu zarządzasz w zakładce Zespół." };

        await prisma.user.update({
            where: { id: userId },
            data: {
                isArchived: true,
                deletedAt: new Date(),
            },
        });

        revalidatePath("/admin/users");
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas archiwizacji konta:", error);
        return { error: "Wystąpił błąd podczas archiwizacji konta." };
    }
}

/**
 * Przywraca zarchiwizowane konto klienta.
 */
export async function restoreUserAccount(userId: string) {
    await assertPermission("MANAGE_STAFF");

    try {
        await prisma.user.update({
            where: { id: userId },
            data: {
                isArchived: false,
                deletedAt: null,
            },
        });

        revalidatePath("/admin/users");
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas przywracania konta:", error);
        return { error: "Wystąpił błąd podczas przywracania konta." };
    }
}

export interface UserProfile360Data {
    id: string;
    fullName: string;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string;
    role: string;
    avatarUrl?: string | null;
    createdAt: string;
    noShowCount: number;
    noShowBypass: boolean;
    lastNoShowAt?: string | null;
    noShowDaysRemaining?: number | null;
    isNoShowExpired?: boolean;
    isBlocked: boolean;
    isArchived: boolean;
    technicalNotes?: string | null;
    cutProfile: ClientCutProfileView | null;
    tags: string[];
    preferences?: {
        favoriteDrink?: string;
        hairStyle?: string;
        allergies?: string;
        notes?: string;
    } | null;
    restrictions: {
        id: string;
        barberId: string;
        barberName: string;
        reason?: string | null;
        createdAt: string;
    }[];
    isVip: boolean;
    vipPlanName?: string | null;
    vipExpiresAt?: string | null;
    /** Czy oglądający ma uprawnienie „Finanse” (kwoty łączne i transakcje). */
    canViewFinances: boolean;
    metrics: {
        /** null bez uprawnienia „Finanse”. */
        totalSpent: number | null;
        completedVisits: number;
        confirmedVisits: number;
        cancelledVisits: number;
        noShowVisits: number;
        /** null bez uprawnienia „Finanse”. */
        averageSpend: number | null;
        favoriteBarberName?: string | null;
    };
    reservations: {
        id: string;
        startTime: string;
        endTime: string;
        status: string;
        totalPrice: number;
        paymentMethod: string;
        paymentStatus: string;
        internalNotes?: string | null;
        cancellationReason?: string | null;
        barber: {
            name: string;
            role?: string | null;
            imageUrl?: string | null;
        };
        services: {
            name: string;
            duration: number;
            price: number;
        }[];
    }[];
    transactions: {
        id: string;
        number: string;
        type: string;
        totalAmount: number;
        discountAmount: number;
        tipAmount: number;
        paymentMethod: string;
        isRefund: boolean;
        items: string[];
        createdAt: string;
    }[];
    retention: RetentionInfo;
    marketing: {
        email: boolean;
        consentAt: string | null;
        source: string | null;
        optOutAt: string | null;
    };
    noShowLimit: number;
}

/**
 * Pobiera pełną kartę klienta 360° wraz z historią wizyt, LTV, transakcjami i notatkami CRM.
 * Bez VIEW_FINANCES suma wydatków i średni rachunek są null, a lista transakcji pusta (`canViewFinances: false`).
 */
export async function getUserProfile360(userId: string): Promise<UserProfile360Data | null> {
    const viewer = await assertPermission("VIEW_CUSTOMERS");
    const canViewFinances = hasPermission(viewer, "VIEW_FINANCES");

    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            cutProfile: { include: { updatedBy: { select: { fullName: true } } } },
            restrictions: {
                include: { barber: { select: { name: true } } },
                orderBy: { createdAt: "desc" },
            },
            subscriptions: {
                where: {
                    status: "ACTIVE",
                    expiresAt: { gt: new Date() },
                },
                include: { plan: { select: { name: true } } },
                take: 1,
            },
            reservations: {
                include: {
                    barber: { select: { name: true, role: true, imageUrl: true } },
                    services: {
                        include: { service: { select: { name: true } } },
                    },
                },
                orderBy: { startTime: "desc" },
            },
            transactions: {
                orderBy: { createdAt: "desc" },
                include: { items: { select: { serviceName: true, quantity: true } } },
            },
        },
    });

    if (!user) return null;

    const now = new Date();
    const settings = await prisma.salonSettings.findUnique({ where: { id: "default" }, select: { maxNoShowStrikes: true } });
    const retention = computeRetention(
        user.reservations.filter((r) => r.status === "COMPLETED").map((r) => r.startTime),
        user.reservations.filter((r) => r.status === "CONFIRMED").map((r) => r.startTime),
        now
    );

    const phone = `${user.phonePrefix || "+48"} ${user.phoneBody || ""}`.trim();
    const activeSub = user.subscriptions[0];
    const isVip = Boolean(activeSub);

    const completedVisits = user.reservations.filter((r) => r.status === "COMPLETED").length;
    const confirmedVisits = user.reservations.filter((r) => r.status === "CONFIRMED").length;
    const cancelledVisits = user.reservations.filter((r) => r.status === "CANCELLED").length;
    const noShowVisits = user.reservations.filter((r) => r.status === "NO_SHOW").length;

    const totalSpentFromReservations = user.reservations
        .filter((r) => r.status === "COMPLETED" || r.status === "CONFIRMED")
        .reduce((sum, r) => sum + Number(r.totalPrice), 0);
    const totalSpentFromTrx = user.transactions.reduce((sum, t) => sum + Number(t.totalAmount), 0);
    const totalSpent = totalSpentFromTrx > 0 ? totalSpentFromTrx : totalSpentFromReservations;

    const successfulVisitsCount = completedVisits + confirmedVisits;
    const averageSpend = successfulVisitsCount > 0 ? Math.round((totalSpent / successfulVisitsCount) * 100) / 100 : 0;

    const barberCounts: Record<string, number> = {};
    for (const r of user.reservations) {
        if (r.status === "COMPLETED" || r.status === "CONFIRMED") {
            barberCounts[r.barber.name] = (barberCounts[r.barber.name] || 0) + 1;
        }
    }
    let favoriteBarberName: string | null = null;
    let maxBarberVisits = 0;
    for (const [name, count] of Object.entries(barberCounts)) {
        if (count > maxBarberVisits) {
            maxBarberVisits = count;
            favoriteBarberName = name;
        }
    }

    const noShowEval = evaluateNoShowState({
        noShowCount: user.noShowCount,
        lastNoShowAt: user.lastNoShowAt,
        noShowBypass: user.noShowBypass,
        isBlocked: user.isBlocked,
    });

    return {
        id: user.id,
        fullName: user.fullName || "Klient Salonu",
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone,
        role: user.role,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt.toISOString(),
        noShowCount: user.noShowCount,
        noShowBypass: user.noShowBypass,
        lastNoShowAt: user.lastNoShowAt ? user.lastNoShowAt.toISOString() : null,
        noShowDaysRemaining: noShowEval.daysRemaining,
        isNoShowExpired: noShowEval.isExpired,
        isBlocked: user.isBlocked,
        isArchived: user.isArchived,
        technicalNotes: user.technicalNotes,
        cutProfile: user.cutProfile
            ? {
                  sides: user.cutProfile.sides,
                  fade: user.cutProfile.fade,
                  top: user.cutProfile.top,
                  beard: user.cutProfile.beard,
                  product: user.cutProfile.product,
                  notes: user.cutProfile.notes,
                  updatedAt: user.cutProfile.updatedAt.toISOString(),
                  updatedByName: user.cutProfile.updatedBy?.fullName ?? null,
              }
            : null,
        tags: user.tags || [],
        preferences: (user.preferences as {
            favoriteDrink?: string;
            hairStyle?: string;
            allergies?: string;
            notes?: string;
        }) || null,
        restrictions: (user.restrictions || []).map((r) => ({
            id: r.id,
            barberId: r.barberId,
            barberName: r.barber?.name || "Barber",
            reason: r.reason,
            createdAt: r.createdAt.toISOString(),
        })),
        isVip,
        vipPlanName: activeSub?.plan.name || null,
        vipExpiresAt: activeSub ? activeSub.expiresAt.toISOString() : null,
        canViewFinances,
        metrics: {
            totalSpent: canViewFinances ? Math.round(totalSpent * 100) / 100 : null,
            completedVisits,
            confirmedVisits,
            cancelledVisits,
            noShowVisits,
            averageSpend: canViewFinances ? averageSpend : null,
            favoriteBarberName,
        },
        reservations: user.reservations.map((r) => ({
            id: r.id,
            startTime: r.startTime.toISOString(),
            endTime: r.endTime.toISOString(),
            status: r.status,
            totalPrice: Number(r.totalPrice),
            paymentMethod: r.paymentMethod,
            paymentStatus: r.paymentStatus,
            internalNotes: r.internalNotes,
            cancellationReason: r.cancellationReason,
            barber: {
                name: r.barber.name,
                role: r.barber.role,
                imageUrl: r.barber.imageUrl,
            },
            services: r.services.map((s) => ({
                name: s.service.name,
                duration: s.duration,
                price: Number(s.priceAtBooking),
            })),
        })),
        transactions: (canViewFinances ? user.transactions : []).map((t) => ({
            id: t.id,
            number: t.number,
            type: t.type,
            totalAmount: Number(t.totalAmount),
            discountAmount: Number(t.discountAmount),
            tipAmount: Number(t.tipAmount),
            paymentMethod: t.paymentType ?? t.paymentMethod,
            isRefund: t.type === "REFUND" || Boolean(t.refundOfId),
            items: t.items.map((i) => `${i.serviceName ?? "Pozycja"}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`),
            createdAt: t.createdAt.toISOString(),
        })),
        retention,
        marketing: {
            email: user.marketingEmailConsent,
            consentAt: user.marketingConsentAt?.toISOString() ?? null,
            source: user.marketingConsentSource,
            optOutAt: user.marketingOptOutAt?.toISOString() ?? null,
        },
        noShowLimit: settings?.maxNoShowStrikes ?? 3,
    };
}

/**
 * Zapisuje stałe notatki o preferencjach klienta (CRM technicalNotes).
 */
export async function updateUserTechnicalNotes(userId: string, technicalNotes: string) {
    await assertPermission("VIEW_CUSTOMERS");

    try {
        await prisma.user.update({
            where: { id: userId },
            data: { technicalNotes: technicalNotes.trim() || null },
        });

        revalidatePath(`/admin/users/${userId}`);
        revalidatePath("/admin/users");
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas zapisywania preferencji klienta:", error);
        return { error: "Wystąpił błąd podczas zapisywania notatek." };
    }
}

/**
 * Aktualizuje tagi CRM oraz szczegółowe preferencje klienta (napój, styl, alergie).
 */
export async function updateClientTagsAndPreferencesAction(
    userId: string,
    data: {
        tags: string[];
        preferences: {
            favoriteDrink?: string;
            hairStyle?: string;
            allergies?: string;
            notes?: string;
        };
    }
) {
    await assertPermission("VIEW_CUSTOMERS");

    try {
        const cleanTags = Array.from(new Set(data.tags.map((t) => t.trim()).filter(Boolean)));

        await prisma.user.update({
            where: { id: userId },
            data: {
                tags: cleanTags,
                preferences: data.preferences,
            },
        });

        await recordAuditLog({
            action: "UPDATE_CLIENT_PREFERENCES",
            entity: "User",
            entityId: userId,
            newValues: {
                tagsCount: cleanTags.length,
                preferences: data.preferences,
            },
        });

        revalidatePath(`/admin/users/${userId}`);
        revalidatePath("/admin/users");
        return { success: true, tags: cleanTags, preferences: data.preferences };
    } catch (error) {
        console.error("Błąd podczas aktualizacji tagów i preferencji:", error);
        return { error: "Wystąpił błąd podczas zapisu preferencji." };
    }
}

/**
 * Pobiera listę aktywnych barberów na potrzeby konfiguracji reguł wykluczeń.
 */
export async function getBarbersListForRestrictions() {
    await assertPermission("VIEW_CUSTOMERS");

    return prisma.barber.findMany({
        where: { isActive: true },
        select: { id: true, name: true, role: true, imageUrl: true },
        orderBy: { name: "asc" },
    });
}

/**
 * Dodaje regułę zakazu obsługi klienta u danego barbera (ClientBarberRestriction).
 */
export async function addClientBarberRestrictionAction(
    userId: string,
    barberId: string,
    reason?: string
) {
    await assertPermission("MANAGE_APPOINTMENTS");

    if (!userId || !barberId) {
        return { error: "Wybierz klienta oraz barbera." };
    }

    try {
        const restriction = await prisma.clientBarberRestriction.upsert({
            where: {
                userId_barberId: {
                    userId,
                    barberId,
                },
            },
            create: {
                userId,
                barberId,
                reason: reason?.trim() || "Zakaz obsługi nałożony przez salon.",
            },
            update: {
                reason: reason?.trim() || "Zakaz obsługi nałożony przez salon.",
            },
            include: {
                barber: { select: { name: true } },
            },
        });

        await recordAuditLog({
            action: "CLIENT_RESTRICTION_ADDED",
            entity: "ClientBarberRestriction",
            entityId: restriction.id,
            newValues: {
                userId,
                barberId,
                barberName: restriction.barber.name,
                reason: restriction.reason,
            },
        });

        revalidatePath(`/admin/users/${userId}`);
        return {
            success: true,
            restriction: {
                id: restriction.id,
                barberId: restriction.barberId,
                barberName: restriction.barber.name,
                reason: restriction.reason,
                createdAt: restriction.createdAt.toISOString(),
            },
        };
    } catch (error) {
        console.error("Błąd podczas dodawania reguły zakazu:", error);
        return { error: "Wystąpił błąd podczas dodawania reguły zakazu." };
    }
}

/**
 * Usuwa regułę zakazu obsługi klienta u barbera.
 */
export async function removeClientBarberRestrictionAction(restrictionId: string, userId: string) {
    await assertPermission("MANAGE_APPOINTMENTS");

    try {
        const deleted = await prisma.clientBarberRestriction.delete({
            where: { id: restrictionId },
            include: { barber: { select: { name: true } } },
        });

        await recordAuditLog({
            action: "CLIENT_RESTRICTION_REMOVED",
            entity: "ClientBarberRestriction",
            entityId: restrictionId,
            newValues: {
                userId,
                barberName: deleted.barber.name,
            },
        });

        revalidatePath(`/admin/users/${userId}`);
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas usuwania reguły zakazu:", error);
        return { error: "Wystąpił błąd podczas usuwania reguły zakazu." };
    }
}

export interface MergeCandidateUser {
    id: string;
    fullName: string;
    email: string | null;
    phone: string;
    role: string;
    isGuest: boolean;
    visitsCount: number;
    createdAt: string;
}

/**
 * Wyszukuje profile użytkowników do scalenia z wybranym kontem klienta.
 */
export async function searchUsersForMergeAction(
    query: string,
    currentUserId: string
): Promise<MergeCandidateUser[]> {
    await assertPermission("MANAGE_STAFF");

    const cleanQuery = query.trim();
    if (cleanQuery.length < 2) return [];

    const users = await prisma.user.findMany({
        where: {
            id: { not: currentUserId },
            isArchived: false,
            OR: [
                { fullName: { contains: cleanQuery, mode: "insensitive" } },
                { email: { contains: cleanQuery, mode: "insensitive" } },
                { phoneBody: { contains: cleanQuery } },
            ],
        },
        select: {
            id: true,
            fullName: true,
            email: true,
            phonePrefix: true,
            phoneBody: true,
            role: true,
            isGuest: true,
            createdAt: true,
            _count: {
                select: { reservations: true },
            },
        },
        take: 8,
        orderBy: { createdAt: "desc" },
    });

    return users.map((u) => ({
        id: u.id,
        fullName: u.fullName || "Gość",
        email: u.email,
        phone: `${u.phonePrefix || "+48"} ${u.phoneBody || ""}`.trim(),
        role: u.role,
        isGuest: u.isGuest,
        visitsCount: u._count.reservations,
        createdAt: u.createdAt.toISOString(),
    }));
}

/**
 * Bezpiecznie scala konto źródłowe z kontem docelowym (Merge Duplikatów Kont).
 * Przenosi wszystkie rezerwacje, transakcje, opinie, subskrypcje, powiadomienia,
 * scala tagi i preferencje, archiwizuje konto źródłowe i rejestruje wpis w AuditLog.
 */
export async function mergeUserAccountsAction(params: {
    sourceUserId: string;
    targetUserId: string;
}) {
    await assertPermission("MANAGE_STAFF");

    const { sourceUserId, targetUserId } = params;

    if (!sourceUserId || !targetUserId) {
        return { error: "Podaj identyfikatory obu kont do scalenia." };
    }

    if (sourceUserId === targetUserId) {
        return { error: "Nie można scalić konta z samym sobą." };
    }

    try {
        const [sourceUser, targetUser] = await Promise.all([
            prisma.user.findUnique({
                where: { id: sourceUserId },
                include: {
                    reservations: { select: { id: true } },
                    transactions: { select: { id: true } },
                },
            }),
            prisma.user.findUnique({
                where: { id: targetUserId },
            }),
        ]);

        if (!sourceUser || !targetUser) {
            return { error: "Jedno z wybranych kont nie istnieje w bazie." };
        }

        if (sourceUser.isArchived) {
            return { error: "Konto źródłowe zostało już wcześniej zarchiwizowane lub scalone." };
        }

        const reservationsCount = sourceUser.reservations.length;
        const transactionsCount = sourceUser.transactions.length;

        await prisma.$transaction(async (tx) => {
            await tx.reservation.updateMany({
                where: { userId: sourceUserId },
                data: { userId: targetUserId },
            });

            await tx.transaction.updateMany({
                where: { userId: sourceUserId },
                data: { userId: targetUserId },
            });

            await tx.review.updateMany({
                where: { userId: sourceUserId },
                data: { userId: targetUserId },
            });

            await tx.userSubscription.updateMany({
                where: { userId: sourceUserId },
                data: { userId: targetUserId },
            });

            await tx.notification.updateMany({
                where: { userId: sourceUserId },
                data: { userId: targetUserId },
            });

            const sourceRestrictions = await tx.clientBarberRestriction.findMany({
                where: { userId: sourceUserId },
            });
            for (const r of sourceRestrictions) {
                await tx.clientBarberRestriction.upsert({
                    where: {
                        userId_barberId: {
                            userId: targetUserId,
                            barberId: r.barberId,
                        },
                    },
                    create: {
                        userId: targetUserId,
                        barberId: r.barberId,
                        reason: r.reason,
                    },
                    update: {},
                });
            }
            await tx.clientBarberRestriction.deleteMany({
                where: { userId: sourceUserId },
            });

            const combinedTags = Array.from(
                new Set([...(targetUser.tags || []), ...(sourceUser.tags || [])])
            );

            const targetPref = (targetUser.preferences as Record<string, string>) || {};
            const sourcePref = (sourceUser.preferences as Record<string, string>) || {};
            const mergedPreferences = {
                favoriteDrink: targetPref.favoriteDrink || sourcePref.favoriteDrink || "",
                hairStyle: targetPref.hairStyle || sourcePref.hairStyle || "",
                allergies: [targetPref.allergies, sourcePref.allergies].filter(Boolean).join("; ") || "",
                notes: [targetPref.notes, sourcePref.notes].filter(Boolean).join("\n") || "",
            };

            const mergedNotes = [
                targetUser.technicalNotes,
                sourceUser.technicalNotes
                    ? `[Scalono z konta ${sourceUser.fullName} (${sourceUser.email})]:\n${sourceUser.technicalNotes}`
                    : null,
            ]
                .filter(Boolean)
                .join("\n\n");

            await tx.user.update({
                where: { id: targetUserId },
                data: {
                    tags: combinedTags,
                    preferences: mergedPreferences,
                    technicalNotes: mergedNotes || null,
                    noShowCount: Math.max(targetUser.noShowCount, sourceUser.noShowCount),
                },
            });

            await tx.user.update({
                where: { id: sourceUserId },
                data: {
                    isArchived: true,
                    deletedAt: new Date(),
                    technicalNotes: `[KONTO SCALONE Z: ${targetUser.fullName} (${targetUser.id}) Dnia: ${new Date().toISOString()}]`,
                },
            });

            await recordAuditLog({
                action: "USER_MERGE",
                entity: "User",
                entityId: targetUserId,
                newValues: {
                    sourceUserId,
                    sourceEmail: sourceUser.email,
                    sourceName: sourceUser.fullName,
                    targetUserId,
                    targetEmail: targetUser.email,
                    reservationsMoved: reservationsCount,
                    transactionsMoved: transactionsCount,
                    mergedTagsCount: combinedTags.length,
                },
            });
        });

        revalidatePath("/admin/users");
        revalidatePath(`/admin/users/${targetUserId}`);
        revalidatePath(`/admin/users/${sourceUserId}`);
        revalidatePath("/admin/calendar");

        return {
            success: true,
            targetUserId,
            reservationsMoved: reservationsCount,
            transactionsMoved: transactionsCount,
        };
    } catch (error) {
        console.error("Błąd podczas scalania kont użytkowników:", error);
        return { error: "Wystąpił błąd podczas procesu scalania kont." };
    }
}

/**
 * Eksportuje kompletną paczkę danych osobowych klienta w formacie JSON oraz HTML/Druk (RODO Art. 15 i 20).
 */
export async function exportClientGdprDataAction(userId: string) {
    await assertPermission("VIEW_CUSTOMERS");

    try {
        const dataPackage = await fetchClientGdprDataPackage(userId);
        if (!dataPackage) {
            return { error: "Nie znaleziono użytkownika." };
        }

        const htmlContent = generatePrintableGdprHtml(dataPackage);

        await recordAuditLog({
            action: "GDPR_DATA_EXPORT",
            entity: "User",
            entityId: userId,
            newValues: {
                clientName: dataPackage.profile.fullName,
                reservationsCount: dataPackage.reservations.length,
                transactionsCount: dataPackage.transactions.length,
            },
        });

        return {
            success: true,
            dataPackage,
            htmlContent,
            fileName: `dane_rodo_${dataPackage.profile.lastName.toLowerCase()}_${userId.slice(-6)}.json`,
        };
    } catch (error) {
        console.error("Błąd podczas eksportu danych RODO:", error);
        return { error: "Wystąpił błąd podczas generowania paczki danych RODO." };
    }
}

/**
 * Wykonuje procedurę ANONIM: trwale zamazuje dane osobowe klienta (RODO Art. 17).
 * Wymaga potwierdzenia słowem kluczowym "ANONIM".
 */
export async function anonymizeClientAccountAction(userId: string, confirmationWord: string) {
    const adminUser = await assertPermission("MANAGE_STAFF");

    if (confirmationWord !== "ANONIM") {
        return { error: 'Wpisz dokładnie słowo "ANONIM", aby potwierdzić anonimizację konta.' };
    }

    const res = await executeAnonymizeUserAccount({
        userId,
        requestedBy: "ADMIN",
        adminUserId: adminUser?.id,
        reason: "Wniosek klienta o usunięcie danych osobowych (RODO Art. 17)",
    });

    if (!res.success) {
        return { error: res.error || "Błąd podczas anonimizacji konta." };
    }

    const authDeletion = await deleteSupabaseAuthUser({ userId, actorUserId: adminUser.id, requestedBy: "ADMIN" });

    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/calendar");

    if (!authDeletion.ok) {
        return { success: true, warning: "Dane zanonimizowano, ale konta logowania nie udało się usunąć – administratorzy dostali alert." };
    }
    return { success: true };
}

/**
 * Przełącza status Bypass No-Show (Klient Zaufany/VIP) dla wybranego użytkownika.
 */
export async function toggleClientNoShowBypassAction(userId: string, enabled?: boolean) {
    await assertPermission("MANAGE_NO_SHOW");

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, noShowBypass: true, isBlocked: true },
    });

    if (!user) return { error: "Nie znaleziono użytkownika." };

    const newBypass = enabled !== undefined ? enabled : !user.noShowBypass;

    await prisma.user.update({
        where: { id: userId },
        data: {
            noShowBypass: newBypass,
            ...(newBypass && user.isBlocked ? { isBlocked: false } : {}),
        },
    });

    await recordAuditLog({
        action: "CLIENT_NO_SHOW_BYPASS_TOGGLED",
        entity: "User",
        entityId: userId,
        reason: newBypass
            ? "Włączenie statusu Bypass No-Show (Klient Zaufany/VIP)"
            : "Wyłączenie statusu Bypass No-Show",
        oldValues: { noShowBypass: user.noShowBypass },
        newValues: { noShowBypass: newBypass },
    });

    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${userId}`);

    return { success: true, noShowBypass: newBypass };
}

/**
 * Ręcznie wygasza przedawnione ostrzeżenia No-Show dla klienta, jeśli minęło >60 dni.
 */
export async function expireClientOutdatedNoShowAction(userId: string) {
    await assertPermission("MANAGE_NO_SHOW");

    const result = await checkAndCleanExpiredNoShowForUser(userId);
    if (!result) return { error: "Nie znaleziono użytkownika." };

    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${userId}`);

    return { success: true, evaluation: result };
}

