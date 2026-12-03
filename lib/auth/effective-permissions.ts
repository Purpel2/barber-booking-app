import type { Permission, Role } from "@prisma/client";

export const SELF_DEMOTION_GUARDED: Permission[] = ["VIEW_FINANCES", "MANAGE_STAFF"];

export const ALL_PERMISSIONS: Permission[] = [
    "VIEW_SALON_CALENDAR",
    "MANAGE_APPOINTMENTS",
    "MANAGE_SCHEDULES",
    "VIEW_CUSTOMERS",
    "MANAGE_NO_SHOW",
    "MANAGE_COMMUNICATIONS",
    "MANAGE_SERVICES",
    "MANAGE_STAFF",
    "MANAGE_PRODUCTS",
    "VIEW_FINANCES",
    "ISSUE_REFUNDS",
    "EXPORT_DATA",
    "MANAGE_SETTINGS",
];

/** Efektywne uprawnienia: ADMIN = wszystkie; STAFF = rola ∪ indywidualne; pozostali = brak. */
export function computeEffectivePermissions(input: {
    role: Role;
    rolePermissions: Permission[];
    customPermissions: Permission[];
}): Permission[] {
    if (input.role === "ADMIN") return [...ALL_PERMISSIONS];
    if (input.role !== "STAFF") return [];
    const set = new Set([...input.rolePermissions, ...input.customPermissions]);
    return ALL_PERMISSIONS.filter((p) => set.has(p));
}

/** Chronione uprawnienia, które użytkownik straci po zmianie. */
export function detectSelfDemotion(before: Permission[], after: Permission[]): Permission[] {
    return SELF_DEMOTION_GUARDED.filter((p) => before.includes(p) && !after.includes(p));
}
