"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import type { Permission } from "@prisma/client";
import {
    createStaffInvitation,
    getStaffInvitations,
    revokeStaffInvitation,
    type StaffInvitation,
} from "@/lib/staff-invitations";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { normalizePresetColor } from "@/lib/ui/color-presets";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { deliveryStatusOf } from "@/lib/notifications/dispatch-status";
import { transactionalEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { findScheduleCollisions, loadScheduleCollisionInputs, type ScheduleCollision } from "@/lib/staff/schedule-collisions";
import { computeEffectivePermissions, detectSelfDemotion, ALL_PERMISSIONS } from "@/lib/auth/effective-permissions";
import { toWarsawDayKey } from "@/lib/db/locks";
import {
    ALLOWED_IMAGE_MIME_TYPES,
    MAX_IMAGE_SIZE_BYTES,
    uploadServiceImage,
    type UploadImageResult,
} from "@/lib/storage/service-images";
import { uniqueBarberSlug } from "@/lib/barbers/slug-server";
import { BARBER_SLUG_MAX, BARBER_SLUG_RE } from "@/lib/barbers/slug";
import { revalidateBarberPages, saveBarberPageTexts, validateBarberPageTexts } from "@/lib/barbers/page-texts";
import { notifyUser } from "@/lib/notifications/notify-user";
import { notifyBarberScheduleChange } from "@/lib/staff/notify-staff";

export interface StaffRoleItem {
    id: string;
    name: string;
    description?: string | null;
    isProvider: boolean;
    color: string;
    permissions: Permission[];
    assignedUsersCount: number;
}

/**
 * Pobiera listę wszystkich zdefiniowanych ról pracowników w salonie.
 */
export async function getStaffRoles(): Promise<StaffRoleItem[]> {
    await assertPermission("MANAGE_STAFF");

    const roles = await prisma.staffRole.findMany({
        include: {
            _count: {
                select: { users: true },
            },
        },
        orderBy: { createdAt: "asc" },
    });

    return roles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        isProvider: r.isProvider,
        color: r.color,
        permissions: r.permissions,
        assignedUsersCount: r._count.users,
    }));
}

/**
 * Tworzy nową rolę pracowniczą z określonymi uprawnieniami.
 */
export async function createStaffRole(data: {
    name: string;
    description?: string;
    isProvider: boolean;
    color: string;
    permissions: Permission[];
}) {
    await assertPermission("MANAGE_STAFF");

    if (!data.name || data.name.trim().length === 0) {
        return { error: "Nazwa roli jest wymagana." };
    }

    try {
        const existing = await prisma.staffRole.findUnique({
            where: { name: data.name.trim() },
        });

        if (existing) {
            return { error: "Rola o takiej nazwie już istnieje." };
        }

        const newRole = await prisma.staffRole.create({
            data: {
                name: data.name.trim(),
                description: data.description?.trim(),
                isProvider: data.isProvider,
                color: normalizePresetColor(data.color),
                permissions: data.permissions,
            },
        });

        revalidatePath("/admin/staff/roles");
        return {
            success: true,
            role: {
                id: newRole.id,
                name: newRole.name,
                description: newRole.description,
                isProvider: newRole.isProvider,
                color: newRole.color,
                permissions: newRole.permissions,
                assignedUsersCount: 0,
            },
        };
    } catch (error) {
        console.error("Błąd podczas tworzenia roli:", error);
        return { error: "Wystąpił błąd serwera podczas zapisywania roli." };
    }
}

/**
 * Aktualizuje istniejącą rolę pracowniczą.
 */
export async function updateStaffRole(
    id: string,
    data: {
        name: string;
        description?: string;
        isProvider: boolean;
        color: string;
        permissions: Permission[];
    },
    options: { confirmSelfDemotion?: boolean } = {}
): Promise<{ success?: boolean; error?: string; requiresConfirmation?: boolean; lostPermissions?: Permission[] }> {
    const me = await assertPermission("MANAGE_STAFF");

    if (me.role === "STAFF" && me.staffRole?.id === id) {
        const before = computeEffectivePermissions({ role: me.role, rolePermissions: me.staffRole.permissions, customPermissions: me.customPermissions });
        const after = computeEffectivePermissions({ role: me.role, rolePermissions: data.permissions, customPermissions: me.customPermissions });
        const lost = detectSelfDemotion(before, after);
        if (lost.length > 0 && !options.confirmSelfDemotion) {
            return { requiresConfirmation: true, lostPermissions: lost };
        }
    }

    try {
        await prisma.staffRole.update({
            where: { id },
            data: {
                name: data.name.trim(),
                description: data.description?.trim(),
                isProvider: data.isProvider,
                color: normalizePresetColor(data.color),
                permissions: data.permissions,
            },
        });

        revalidatePath("/admin/staff/roles");
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas aktualizacji roli:", error);
        return { error: "Wystąpił błąd serwera podczas aktualizacji roli." };
    }
}

/**
 * Usuwa rolę pracowniczą, o ile nie jest przypisana do żadnego użytkownika.
 */
export async function deleteStaffRole(id: string) {
    await assertPermission("MANAGE_STAFF");

    try {
        const count = await prisma.user.count({
            where: { staffRoleId: id },
        });

        if (count > 0) {
            return {
                error: `Nie można usunąć tej roli, ponieważ jest aktualnie przypisana do ${count} pracownika(ów).`,
            };
        }

        await prisma.staffRole.delete({
            where: { id },
        });

        revalidatePath("/admin/staff/roles");
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas usuwania roli:", error);
        return { error: "Wystąpił błąd serwera podczas usuwania roli." };
    }
}

export interface TeamAccessUser {
    id: string;
    fullName: string;
    email: string | null;
    role: "ADMIN" | "STAFF";
    staffRoleId: string | null;
    staffRoleName: string | null;
    staffRoleColor: string | null;
    customPermissions: Permission[];
    effectivePermissions: Permission[];
    isCurrentUser: boolean;
}

/** Konta personelu z efektywnymi uprawnieniami (macierz "kto co może"). */
export async function getTeamAccessAction(): Promise<TeamAccessUser[]> {
    const me = await assertPermission("MANAGE_STAFF");
    const users = await prisma.user.findMany({
        where: { role: { in: ["ADMIN", "STAFF"] }, isArchived: false },
        select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            customPermissions: true,
            staffRole: { select: { id: true, name: true, permissions: true, color: true } },
        },
        orderBy: [{ role: "asc" }, { fullName: "asc" }],
    });
    return users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role as "ADMIN" | "STAFF",
        staffRoleId: u.staffRole?.id ?? null,
        staffRoleName: u.staffRole?.name ?? null,
        staffRoleColor: u.staffRole?.color ?? null,
        customPermissions: u.customPermissions,
        effectivePermissions: computeEffectivePermissions({
            role: u.role,
            rolePermissions: u.staffRole?.permissions ?? [],
            customPermissions: u.customPermissions,
        }),
        isCurrentUser: u.id === me.id,
    }));
}

/**
 * Rola i uprawnienia indywidualne pracownika (STAFF). Odebranie sobie VIEW_FINANCES / MANAGE_STAFF
 * wymaga `confirmSelfDemotion` – bez niego akcja zwraca listę traconych uprawnień do potwierdzenia.
 */
export async function updateUserAccessAction(input: {
    userId: string;
    staffRoleId: string | null;
    customPermissions: Permission[];
    confirmSelfDemotion?: boolean;
}): Promise<{ success?: boolean; error?: string; requiresConfirmation?: boolean; lostPermissions?: Permission[] }> {
    const me = await assertPermission("MANAGE_STAFF");
    const custom = Array.from(new Set(input.customPermissions)).filter((p) => ALL_PERMISSIONS.includes(p));

    const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { id: true, role: true, customPermissions: true, staffRole: { select: { id: true, permissions: true } } },
    });
    if (!user) return { error: "Nie znaleziono użytkownika." };
    if (user.role !== "STAFF") {
        return { error: "Uprawnienia indywidualne dotyczą kont pracowniczych. Administrator ma pełny dostęp." };
    }

    const newRole = input.staffRoleId
        ? await prisma.staffRole.findUnique({ where: { id: input.staffRoleId }, select: { id: true, permissions: true } })
        : null;
    if (input.staffRoleId && !newRole) return { error: "Wybrana rola nie istnieje." };

    const before = computeEffectivePermissions({ role: user.role, rolePermissions: user.staffRole?.permissions ?? [], customPermissions: user.customPermissions });
    const after = computeEffectivePermissions({ role: user.role, rolePermissions: newRole?.permissions ?? [], customPermissions: custom });

    if (user.id === me.id) {
        const lost = detectSelfDemotion(before, after);
        if (lost.length > 0 && !input.confirmSelfDemotion) {
            return { requiresConfirmation: true, lostPermissions: lost };
        }
    }

    await prisma.user.update({
        where: { id: user.id },
        data: { staffRoleId: newRole?.id ?? null, customPermissions: custom },
    });
    await recordAuditLog({
        userId: me.id,
        action: "USER_ACCESS_UPDATED",
        entity: "User",
        entityId: user.id,
        oldValues: { staffRoleId: user.staffRole?.id ?? null, customPermissions: user.customPermissions, effective: before },
        newValues: { staffRoleId: newRole?.id ?? null, customPermissions: custom, effective: after },
        reason: user.id === me.id ? "Zmiana własnych uprawnień (potwierdzona)" : undefined,
    });
    revalidatePath("/admin/staff/roles");
    revalidatePath("/admin", "layout");
    return { success: true };
}

export interface AccountSearchItem {
    id: string;
    fullName: string;
    email: string | null;
    role: "USER" | "STAFF" | "ADMIN";
    avatarUrl?: string | null;
}

/** Wyszukiwanie istniejących kont (np. klienta, który zostaje pracownikiem). */
export async function searchAccountsForAccessAction(query: string): Promise<AccountSearchItem[]> {
    await assertPermission("MANAGE_STAFF");
    const q = query.trim();
    if (q.length < 2) return [];
    const users = await prisma.user.findMany({
        where: {
            isArchived: false,
            deletedAt: null,
            OR: [{ fullName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }],
        },
        select: { id: true, fullName: true, email: true, role: true, avatarUrl: true },
        take: 10,
        orderBy: { fullName: "asc" },
    });
    return users.map((u) => ({ id: u.id, fullName: u.fullName || "Bez nazwy", email: u.email, role: u.role, avatarUrl: u.avatarUrl }));
}

/**
 * Typ konta (USER / STAFF / ADMIN) + rola pracownicza. Przeniesione z Bazy Klientów.
 * Nie można zmienić własnego typu konta ani zdegradować ostatniego administratora.
 */
export async function setAccountTypeAction(input: {
    userId: string;
    role: "USER" | "STAFF" | "ADMIN";
    staffRoleId?: string | null;
}): Promise<{ success?: boolean; error?: string }> {
    const me = await assertPermission("MANAGE_STAFF");
    if (input.userId === me.id) return { error: "Nie możesz zmienić typu własnego konta." };
    if (!["USER", "STAFF", "ADMIN"].includes(input.role)) return { error: "Nieznany typ konta." };
    if (input.role === "ADMIN" && me.role !== "ADMIN") return { error: "Tylko administrator może nadać rolę administratora." };

    const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true, role: true, staffRoleId: true, isArchived: true } });
    if (!user || user.isArchived) return { error: "Nie znaleziono aktywnego konta." };
    if (user.role === "ADMIN" && me.role !== "ADMIN") return { error: "Tylko administrator może zmienić konto administratora." };

    if (user.role === "ADMIN" && input.role !== "ADMIN") {
        const admins = await prisma.user.count({ where: { role: "ADMIN", isArchived: false } });
        if (admins <= 1) return { error: "To jedyny administrator – nadaj najpierw rolę administratora innej osobie." };
    }

    const staffRoleId = input.role === "STAFF" ? input.staffRoleId || null : null;
    if (staffRoleId && !(await prisma.staffRole.findUnique({ where: { id: staffRoleId }, select: { id: true } }))) {
        return { error: "Wybrana rola nie istnieje." };
    }

    await prisma.user.update({
        where: { id: user.id },
        data: { role: input.role, staffRoleId, ...(input.role === "USER" ? { customPermissions: [] } : {}) },
    });
    await recordAuditLog({
        userId: me.id,
        action: "USER_ACCOUNT_TYPE_CHANGED",
        entity: "User",
        entityId: user.id,
        oldValues: { role: user.role, staffRoleId: user.staffRoleId },
        newValues: { role: input.role, staffRoleId },
    });
    if (input.role !== user.role) {
        await notifyUser(
            user.id,
            input.role === "USER"
                ? { title: "Dostęp do panelu salonu wyłączony", message: "Twoje konto jest teraz kontem klienta.", type: "ANNOUNCEMENT", linkUrl: "/profile" }
                : input.role === "ADMIN"
                  ? { title: "Masz dostęp administratora", message: "Możesz zarządzać salonem w panelu administratora.", type: "ANNOUNCEMENT", linkUrl: "/admin" }
                  : { title: "Masz konto pracownika", message: "Masz dostęp do stanowiska barbera i panelu salonu zgodnie z przydzieloną rolą.", type: "ANNOUNCEMENT", linkUrl: "/staff" }
        );
    }
    revalidatePath("/admin/staff/roles");
    revalidatePath("/admin/users");
    revalidatePath("/admin", "layout");
    return { success: true };
}

export interface StaffMemberDetail {
    barberId: string;
    slug: string;
    name: string;
    role: string;
    bio?: string | null;
    imageUrl?: string | null;
    isActive: boolean;
    experienceYears: number;
    breakStartMinute?: number | null;
    breakEndMinute?: number | null;
    userId?: string | null;
    userEmail?: string | null;
    staffRole?: {
        id: string;
        name: string;
        color: string;
    } | null;
    weeklySchedules: {
        dayOfWeek: number;
        startMinute: number;
        endMinute: number;
        isWorking: boolean;
    }[];
    dayOverrides: {
        id: string;
        date: string;
        startMinute: number;
        endMinute: number;
        isWorking: boolean;
    }[];
    commission: { servicePercent: number; isDefault: boolean };
    serviceIds: string[];
    profile: { quote: string | null; fullBio: string | null; specialties: string[] };
}

export interface StaffServiceOption {
    id: string;
    name: string;
    isActive: boolean;
    isAddon: boolean;
    performedByAll: boolean;
}

/**
 * Pobiera listę wszystkich członków personelu salonu wraz z grafikami stałymi i nadpisaniami.
 */
export async function getStaffMembers(): Promise<StaffMemberDetail[]> {
    await assertPermission("MANAGE_STAFF");

    const barbers = await prisma.barber.findMany({
        where: { archivedAt: null },
        include: {
            user: {
                select: {
                    id: true,
                    email: true,
                    staffRole: { select: { id: true, name: true, color: true } },
                },
            },
            schedules: {
                orderBy: { dayOfWeek: "asc" },
            },
            dayOverrides: {
                where: {
                    date: {
                        gte: toWarsawDayKey(new Date()),
                    },
                },
                orderBy: { date: "asc" },
            },
            commissionRates: {
                where: { effectiveFrom: { lte: new Date() } },
                orderBy: { effectiveFrom: "desc" },
                take: 1,
            },
            services: { select: { id: true } },
            profile: { select: { quote: true, fullBio: true, specialties: true } },
        },
        orderBy: { name: "asc" },
    });
    const allTeamServiceIds = (
        await prisma.service.findMany({ where: { barbers: { none: {} } }, select: { id: true } })
    ).map((s) => s.id);

    return barbers.map((b) => ({
        barberId: b.id,
        slug: b.slug,
        name: b.name,
        role: b.role || "Barber",
        bio: b.bio,
        imageUrl: b.imageUrl,
        isActive: b.isActive,
        experienceYears: 3,
        breakStartMinute: b.breakStartMinute,
        breakEndMinute: b.breakEndMinute,
        userId: b.userId,
        userEmail: b.user?.email,
        staffRole: b.user?.staffRole,
        weeklySchedules: b.schedules.map((s) => ({
            dayOfWeek: s.dayOfWeek,
            startMinute: s.startMinute,
            endMinute: s.endMinute,
            isWorking: s.isWorking,
        })),
        dayOverrides: b.dayOverrides.map((o) => ({
            id: o.id,
            date: o.date,
            startMinute: o.startMinute,
            endMinute: o.endMinute,
            isWorking: o.isWorking,
        })),
        commission: b.commissionRates[0]
            ? {
                  servicePercent: Number(b.commissionRates[0].serviceCommissionPercent),
                  isDefault: false,
              }
            : { servicePercent: 40, isDefault: true },
        serviceIds: Array.from(new Set([...b.services.map((s) => s.id), ...allTeamServiceIds])),
        profile: { quote: b.profile?.quote ?? null, fullBio: b.profile?.fullBio ?? null, specialties: b.profile?.specialties ?? [] },
    }));
}

/** Lista usług do przypisania na profilu pracownika. */
export async function getStaffServiceOptions(): Promise<StaffServiceOption[]> {
    await assertPermission("MANAGE_STAFF");
    const services = await prisma.service.findMany({
        select: { id: true, name: true, isActive: true, isAddon: true, _count: { select: { barbers: true } } },
        orderBy: [{ isAddon: "asc" }, { category: "asc" }, { name: "asc" }],
    });
    return services.map((s) => ({
        id: s.id,
        name: s.name,
        isActive: s.isActive,
        isAddon: s.isAddon,
        performedByAll: s._count.barbers === 0,
    }));
}

/** Edycja profilu: imię, stanowisko, krótkie bio, zdjęcie (URL z uploadu do Storage, null = bez zdjęcia) oraz cytat, pełna biografia i specjalizacje ze strony Barberzy. */
export async function updateBarberProfileAction(data: {
    barberId: string;
    slug?: string;
    name: string;
    role?: string;
    bio?: string;
    imageUrl?: string | null;
    quote?: string;
    fullBio?: string;
    specialties?: string[];
}) {
    const admin = await assertPermission("MANAGE_STAFF");
    if (!data.name.trim()) return { error: "Imię i nazwisko jest wymagane." };
    if (data.imageUrl && !/^(https?:\/\/|\/)/.test(data.imageUrl)) {
        return { error: "Nieprawidłowy adres zdjęcia – wgraj plik ponownie." };
    }
    const profileError = validateBarberPageTexts(data);
    if (profileError) return { error: profileError };
    try {
        const before = await prisma.barber.findUnique({ where: { id: data.barberId }, select: { name: true, slug: true, role: true, bio: true, imageUrl: true } });
        if (!before) return { error: "Nie znaleziono pracownika." };
        let slug: string | undefined;
        if (data.slug !== undefined && data.slug.trim() !== before.slug) {
            const wanted = data.slug.trim().toLowerCase();
            if (!BARBER_SLUG_RE.test(wanted) || wanted.length > BARBER_SLUG_MAX) {
                return { error: "Adres może zawierać tylko małe litery bez polskich znaków, cyfry i myślniki (np. adam-nowak)." };
            }
            const taken = await prisma.barber.findUnique({ where: { slug: wanted }, select: { id: true } });
            if (taken && taken.id !== data.barberId) return { error: "Ten adres ma już inny pracownik." };
            slug = wanted;
        }
        await prisma.barber.update({
            where: { id: data.barberId },
            data: {
                ...(slug ? { slug } : {}),
                name: data.name.trim(),
                role: data.role?.trim() || "Barber",
                bio: data.bio?.trim() || null,
                imageUrl: data.imageUrl || null,
            },
        });
        await saveBarberPageTexts(data.barberId, data);
        await recordAuditLog({
            userId: admin.id,
            action: "BARBER_PROFILE_UPDATED",
            entity: "Barber",
            entityId: data.barberId,
            oldValues: before,
            newValues: data,
        });
        revalidateBarberPages();
        return { success: true };
    } catch (error) {
        console.error("Błąd zapisu profilu barbera:", error);
        return { error: "Nie udało się zapisać profilu." };
    }
}

/** Upload zdjęcia pracownika do Supabase Storage (ten sam mechanizm co zdjęcia usług). */
export async function uploadBarberImageAction(formData: FormData): Promise<UploadImageResult> {
    await assertPermission("MANAGE_STAFF");
    const file = formData.get("file") as File | null;
    if (!file) return { success: false, error: "Nie przesłano żadnego pliku." };
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
        return { success: false, error: "Dozwolone formaty: JPG, PNG, WebP." };
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) return { success: false, error: "Plik może mieć maksymalnie 5 MB." };

    try {
        const result = await uploadServiceImage({
            fileBuffer: Buffer.from(await file.arrayBuffer()),
            originalFileName: `barber-${file.name}`,
            contentType: file.type,
        });
        return result;
    } catch (error) {
        console.error("Błąd uploadu zdjęcia barbera:", error);
        return { success: false, error: "Nie udało się przesłać zdjęcia." };
    }
}

/**
 * Usługi wykonywane przez barbera (relacja Service.barbers). Pusta lista przy usłudze = cały zespół,
 * więc odznaczenie takiej usługi zapisuje jawnie pozostałych aktywnych barberów.
 */
export async function setBarberServicesAction(barberId: string, serviceIds: string[]) {
    const admin = await assertPermission("MANAGE_STAFF");
    try {
        const [services, activeBarbers] = await Promise.all([
            prisma.service.findMany({ select: { id: true, barbers: { select: { id: true } } } }),
            prisma.barber.findMany({ where: { isActive: true }, select: { id: true } }),
        ]);
        const wanted = new Set(serviceIds);
        const activeIds = activeBarbers.map((b) => b.id);

        const updates = services.flatMap((s) => {
            const current = s.barbers.map((b) => b.id);
            const allTeam = current.length === 0;
            const performs = allTeam || current.includes(barberId);
            if (performs === wanted.has(s.id)) return [];
            const next = wanted.has(s.id)
                ? [...current, barberId]
                : (allTeam ? activeIds : current).filter((id) => id !== barberId);
            if (next.length === 0) return [];
            return [prisma.service.update({ where: { id: s.id }, data: { barbers: { set: next.map((id) => ({ id })) } } })];
        });

        if (updates.length > 0) await prisma.$transaction(updates);
        await recordAuditLog({
            userId: admin.id,
            action: "BARBER_SERVICES_UPDATED",
            entity: "Barber",
            entityId: barberId,
            newValues: { serviceIds },
        });
        revalidatePath("/admin/staff");
        revalidatePath("/admin/services");
        revalidatePath("/reservations");
        return { success: true, changed: updates.length };
    } catch (error) {
        console.error("Błąd zapisu usług barbera:", error);
        return { error: "Nie udało się zapisać usług pracownika." };
    }
}

/**
 * Tworzy profil nowego fryzjera w salonie wraz z domyślnym harmonogramem pracy (Pn-Pt 08:00 - 16:00).
 */
export async function createBarber(data: {
    name: string;
    role?: string;
    bio?: string;
    imageUrl?: string;
    breakStartMinute?: number;
    breakEndMinute?: number;
    userId: string;
    quote?: string;
    fullBio?: string;
    specialties?: string[];
}) {
    const admin = await assertPermission("MANAGE_STAFF");

    try {
        if (!data.name || data.name.trim().length === 0) {
            return { error: "Imię i nazwisko pracownika jest wymagane." };
        }
        const account = data.userId
            ? await prisma.user.findUnique({ where: { id: data.userId }, select: { id: true, role: true, isArchived: true, barber: { select: { id: true } } } })
            : null;
        if (!account || account.isArchived) return { error: "Wybierz istniejące konto pracownika albo wyślij zaproszenie." };
        if (account.barber) return { error: "To konto ma już profil barbera." };
        const profileError = validateBarberPageTexts(data);
        if (profileError) return { error: profileError };

        const newBarber = await prisma.barber.create({
            data: {
                name: data.name.trim(),
                slug: await uniqueBarberSlug(data.name),
                role: data.role?.trim() || "Barber",
                bio: data.bio?.trim() || null,
                imageUrl: data.imageUrl?.trim() || null,
                breakStartMinute: data.breakStartMinute ?? 720,
                breakEndMinute: data.breakEndMinute ?? 750,
                userId: account.id,
                isActive: true,
            },
        });

        const defaultWorkdays = [1, 2, 3, 4, 5];
        for (const day of defaultWorkdays) {
            await prisma.barberSchedule.create({
                data: {
                    barberId: newBarber.id,
                    dayOfWeek: day,
                    startMinute: 480,
                    endMinute: 960,
                    isWorking: true,
                },
            });
        }

        await saveBarberPageTexts(newBarber.id, data);
        if (account.role === "USER") {
            await prisma.user.update({ where: { id: account.id }, data: { role: "STAFF" } });
        }
        await notifyUser(account.id, {
            title: "Masz profil barbera",
            message: "Salon dodał Twój profil barbera. Grafik, wizyty i rozliczenia znajdziesz na stanowisku.",
            type: "ANNOUNCEMENT",
            linkUrl: "/staff",
        });
        await recordAuditLog({
            userId: admin.id,
            action: "BARBER_CREATED",
            entity: "Barber",
            entityId: newBarber.id,
            newValues: { name: newBarber.name, userId: account.id },
        });

        revalidateBarberPages();
        return { success: true, barberId: newBarber.id };
    } catch (error) {
        console.error("Błąd podczas dodawania nowego fryzjera:", error);
        return { error: "Wystąpił błąd serwera podczas zapisywania profilu fryzjera." };
    }
}

/**
 * Usuwa pracownika dodanego przez pomyłkę albo archiwizuje go, gdy ma historię.
 * Bez wizyt, transakcji i opinii profil jest kasowany (grafik, wyjątki i portfolio razem z nim).
 * Z historią profil jest archiwizowany: znika z panelu, strony i rezerwacji, a raporty zachowują dane.
 * @param barberId - Identyfikator barbera.
 * @returns Tryb wykonanej operacji albo błąd.
 */
export async function removeBarberAction(barberId: string): Promise<{ success?: true; mode?: "DELETED" | "ARCHIVED"; error?: string }> {
    const admin = await assertPermission("MANAGE_STAFF");
    try {
        const barber = await prisma.barber.findUnique({
            where: { id: barberId },
            select: { id: true, name: true, userId: true, isActive: true, archivedAt: true, _count: { select: { reservations: true, transactions: true, reviews: true } } },
        });
        if (!barber || barber.archivedAt) return { error: "Nie znaleziono pracownika." };
        if (barber.isActive) return { error: "Najpierw wstrzymaj pracownika, potem możesz go usunąć." };
        const hasHistory = barber._count.reservations + barber._count.transactions + barber._count.reviews > 0;

        if (hasHistory) {
            await prisma.barber.update({ where: { id: barberId }, data: { isActive: false, archivedAt: new Date() } });
        } else {
            await prisma.$transaction(async (tx) => {
                await tx.waitlistEntry.deleteMany({ where: { barberId } });
                await tx.$executeRaw`UPDATE "TimeSlotBlock" SET "barberIds" = array_remove("barberIds", ${barberId}) WHERE ${barberId} = ANY("barberIds")`;
                await tx.barber.delete({ where: { id: barberId } });
            });
        }
        await recordAuditLog({
            userId: admin.id,
            action: hasHistory ? "BARBER_ARCHIVED" : "BARBER_DELETED",
            entity: "Barber",
            entityId: barberId,
            oldValues: { name: barber.name, userId: barber.userId },
        });
        revalidateBarberPages();
        return { success: true, mode: hasHistory ? "ARCHIVED" : "DELETED" };
    } catch (error) {
        console.error("Błąd usuwania pracownika:", error);
        return { error: "Nie udało się usunąć pracownika." };
    }
}

/**
 * Włącza lub wyłącza aktywność fryzjera w salonie (np. nieobecność długoterminowa bez kasowania historii).
 */
export async function toggleBarberActive(barberId: string, isActive: boolean) {
    const admin = await assertPermission("MANAGE_STAFF");

    try {
        const before = await prisma.barber.findUnique({ where: { id: barberId }, select: { isActive: true, name: true } });
        if (!before) return { error: "Nie znaleziono pracownika." };
        await prisma.barber.update({
            where: { id: barberId },
            data: { isActive },
        });
        await recordAuditLog({
            userId: admin.id,
            action: isActive ? "BARBER_ACTIVATED" : "BARBER_DEACTIVATED",
            entity: "Barber",
            entityId: barberId,
            oldValues: { isActive: before.isActive },
            newValues: { isActive },
            reason: `${isActive ? "Aktywacja" : "Dezaktywacja"} pracownika ${before.name}`,
        });

        revalidateBarberPages();
        return { success: true, isActive };
    } catch (error) {
        console.error("Błąd podczas zmiany statusu aktywności fryzjera:", error);
        return { error: "Wystąpił błąd podczas aktualizacji statusu fryzjera." };
    }
}

export type ScheduleSaveResult =
    | { success: true; collisionsAccepted?: number }
    | { error: string }
    | { requiresConfirmation: true; collisions: ScheduleCollision[] };

/**
 * Aktualizuje stały grafik tygodniowy i przerwę obiadową pracownika.
 * Jeśli przyszłe wizyty wypadną poza nowe godziny lub w przerwę, zwraca listę kolizji;
 * zapis następuje po ponownym wywołaniu z `confirmCollisions: true` (wizyty zostają, recepcja je przenosi).
 */
export async function updateBarberWorkSchedule(
    barberId: string,
    schedules: { dayOfWeek: number; startMinute: number; endMinute: number; isWorking: boolean }[],
    lunchBreak: { startMinute: number; endMinute: number },
    options?: { confirmCollisions?: boolean }
): Promise<ScheduleSaveResult> {
    const admin = await assertPermission("MANAGE_SCHEDULES");

    if (schedules.some((x) => x.dayOfWeek < 1 || x.dayOfWeek > 7)) {
        return { error: "Nieprawidłowy dzień tygodnia." };
    }
    if (schedules.some((x) => x.isWorking && (x.startMinute < 0 || x.endMinute > 1440 || x.startMinute >= x.endMinute))) {
        return { error: "Koniec pracy musi być po początku (w obrębie doby)." };
    }
    const hasLunch = lunchBreak.endMinute > lunchBreak.startMinute;

    try {
        const before = await prisma.barber.findUnique({
            where: { id: barberId },
            select: { name: true, breakStartMinute: true, breakEndMinute: true, schedules: { select: { dayOfWeek: true, startMinute: true, endMinute: true, isWorking: true } } },
        });
        if (!before) return { error: "Nie znaleziono pracownika." };

        const { reservations, overrideDates } = await loadScheduleCollisionInputs(barberId);
        const collisions = findScheduleCollisions(
            reservations,
            schedules.map((d) => ({ ...d, breaks: hasLunch ? [{ ...lunchBreak, name: "Przerwa obiadowa" }] : [] })),
            overrideDates
        );
        if (collisions.length > 0 && !options?.confirmCollisions) {
            return { requiresConfirmation: true, collisions };
        }

        await prisma.$transaction(async (tx) => {
            await tx.barber.update({
                where: { id: barberId },
                data: { breakStartMinute: lunchBreak.startMinute, breakEndMinute: lunchBreak.endMinute },
            });
            await tx.barberSchedule.deleteMany({ where: { barberId, dayOfWeek: 0 } });
            for (const s of schedules) {
                await tx.barberSchedule.upsert({
                    where: { barberId_dayOfWeek: { barberId, dayOfWeek: s.dayOfWeek } },
                    update: { startMinute: s.startMinute, endMinute: s.endMinute, isWorking: s.isWorking },
                    create: { barberId, dayOfWeek: s.dayOfWeek, startMinute: s.startMinute, endMinute: s.endMinute, isWorking: s.isWorking },
                });
            }
            await recordAuditLog({
                tx,
                userId: admin.id,
                action: "BARBER_SCHEDULE_UPDATED",
                entity: "Barber",
                entityId: barberId,
                oldValues: { schedules: before.schedules, lunchBreak: { startMinute: before.breakStartMinute, endMinute: before.breakEndMinute } },
                newValues: { schedules, lunchBreak, collisionsAccepted: collisions.map((c) => c.reservationId) },
                reason: collisions.length
                    ? `Grafik stały ${before.name} zapisany mimo ${collisions.length} kolizji z wizytami`
                    : `Aktualizacja grafiku stałego ${before.name}`,
            });
        });

        revalidatePath("/admin/staff");
        revalidatePath("/admin/calendar");
        revalidatePath("/reservations");
        await notifyBarberScheduleChange(barberId, admin.id, "Zmiana w Twoim grafiku", "Salon zaktualizował Twój grafik stały. Sprawdź godziny pracy.");
        return { success: true, collisionsAccepted: collisions.length };
    } catch (error) {
        console.error("Błąd podczas aktualizacji grafiku:", error);
        return { error: "Wystąpił błąd podczas zapisywania harmonogramu pracy." };
    }
}

/**
 * Tworzy zaproszenie do roli personelu.
 */
export async function createStaffInvitationAction(data: {
    email: string;
    roleId: string;
    origin?: string;
}) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
        return { error: "Podaj poprawny adres e-mail." };
    }
    const role = await prisma.staffRole.findUnique({ where: { id: data.roleId } });
    if (!role) {
        return { error: "Wybrana rola nie istnieje w systemie." };
    }

    const admin = await assertPermission("MANAGE_STAFF");
    const origin = process.env.NEXT_PUBLIC_APP_URL || data.origin;
    const invite = await createStaffInvitation({
        email: data.email,
        roleId: data.roleId,
        roleName: role.name,
        origin,
    });

    const salon = await getPublicSalonProfile().catch(() => null);
    const mail = await sendEmail({
        to: invite.email,
        subject: `Zaproszenie do zespołu ${salon?.name ?? "Fresh Cut"}`,
        text: `Cześć,\n\n${admin.fullName} zaprasza Cię do zespołu ${salon?.name ?? "Fresh Cut"} jako: ${role.name}.\nZałóż konto (link ważny 7 dni, tylko dla tego adresu):\n${invite.inviteLink}\n`,
        html: transactionalEmailHtml({
            heading: "Zaproszenie do zespołu",
            intro: `${admin.fullName} zaprasza Cię do zespołu ${salon?.name ?? "Fresh Cut"}. Załóż konto, korzystając z przycisku poniżej – link działa 7 dni i tylko dla tego adresu e-mail.`,
            rows: [
                ["Rola", role.name],
                ["Adres e-mail", invite.email],
            ],
            cta: { label: "Załóż konto pracownika", url: invite.inviteLink },
            salon,
        }),
    });
    const emailStatus = deliveryStatusOf(mail);
    await prisma.notificationDeliveryLog.create({
        data: {
            referenceId: invite.id,
            userId: null,
            channel: "EMAIL_STAFF_INVITE",
            recipient: invite.email,
            status: emailStatus,
            error: mail.error ?? null,
            providerMessageId: mail.messageId,
            metadata: { provider: mail.provider },
        },
    }).catch((err: unknown) => console.error("[staff-invite] Wpis dziennika doręczeń nieudany:", err));
    await recordAuditLog({ userId: admin.id, action: "STAFF_INVITATION_CREATED", entity: "StaffInvitation", entityId: invite.id, newValues: { email: invite.email, roleId: role.id, roleName: role.name, emailStatus } });

    revalidatePath("/admin/staff");
    return { success: true, invite, emailStatus, emailError: emailStatus === "FAILED" ? mail.error ?? "Błąd dostawcy e-mail" : null };
}

/**
 * Pobiera listę zaproszeń personelu.
 */
export async function getStaffInvitationsAction(): Promise<StaffInvitation[]> {
    await assertPermission("MANAGE_STAFF");
    return getStaffInvitations();
}

/**
 * Unieważnia zaproszenie do personelu.
 */
export async function revokeStaffInvitationAction(inviteId: string): Promise<{ success: boolean; error?: string }> {
    await assertPermission("MANAGE_STAFF");

    try {
        const ok = await revokeStaffInvitation(inviteId);
        revalidatePath("/admin/staff");
        return ok ? { success: true } : { success: false, error: "Zaproszenie zostało już wykorzystane lub unieważnione." };
    } catch {
        return { success: false, error: "Nie udało się unieważnić zaproszenia." };
    }
}

