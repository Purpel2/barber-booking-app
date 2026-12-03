import type { Permission, Role } from "@prisma/client";

export type { Permission, Role };

export interface CurrentUserWithStaff {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    fullName: string;
    avatarUrl?: string | null;
    role: Role;
    isBlocked: boolean;
    isArchived: boolean;
    customPermissions: Permission[];
    staffRole?: {
        id: string;
        name: string;
        isProvider: boolean;
        color: string;
        permissions: Permission[];
    } | null;
    barber?: {
        id: string;
        name: string;
        role: string;
        imageUrl?: string | null;
        breakStartMinute?: number | null;
        breakEndMinute?: number | null;
    } | null;
}

/**
 * Sprawdza, czy użytkownik posiada dane uprawnienie (funkcja czysta, bezpieczna dla komponentów klienckich).
 * Administrator (ADMIN) posiada automatycznie wszystkie uprawnienia.
 * Pracownik (STAFF) posiada uprawnienia wynikające ze swojej roli StaffRole oraz uprawnień indywidualnych.
 */
export function hasPermission(
    user: CurrentUserWithStaff | null | undefined,
    permission: Permission
): boolean {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    if (user.role !== "STAFF") return false;

    const rolePermissions = user.staffRole?.permissions ?? [];
    if (rolePermissions.includes(permission)) return true;

    const custom = user.customPermissions ?? [];
    return custom.includes(permission);
}
