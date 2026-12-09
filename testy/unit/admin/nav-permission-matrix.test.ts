import { describe, it, expect } from "vitest";
import { getFilteredNavItems } from "@/lib/admin/nav";
import type { CurrentUserWithStaff, Permission } from "@/lib/auth/permissions";

/** Uprawnienia stron panelu (requirePagePermission w page.tsx); wystarczy jedno z listy. */
const PAGE_ACCESS: Record<string, Permission[]> = {
    "/admin": ["VIEW_SALON_CALENDAR"],
    "/admin/calendar": ["VIEW_SALON_CALENDAR"],
    "/admin/reservations": ["VIEW_SALON_CALENDAR"],
    "/admin/users": ["VIEW_CUSTOMERS"],
    "/admin/communications": ["MANAGE_COMMUNICATIONS"],
    "/admin/cms": ["MANAGE_COMMUNICATIONS"],
    "/admin/portfolio": ["MANAGE_COMMUNICATIONS"],
    "/admin/transactions": ["VIEW_FINANCES"],
    "/admin/reports": ["VIEW_FINANCES"],
    "/admin/services": ["MANAGE_SERVICES"],
    "/admin/services/promotions": ["MANAGE_SERVICES"],
    "/admin/discount-codes": ["MANAGE_SERVICES"],
    "/admin/membership": ["MANAGE_SERVICES"],
    "/admin/staff": ["MANAGE_STAFF", "MANAGE_SCHEDULES"],
    "/admin/staff/roles": ["MANAGE_STAFF"],
    "/admin/settings": ["MANAGE_SETTINGS"],
    "/admin/audit": ["MANAGE_SETTINGS"],
};

const ALL: Permission[] = [
    "VIEW_SALON_CALENDAR",
    "MANAGE_APPOINTMENTS",
    "MANAGE_STAFF",
    "MANAGE_SCHEDULES",
    "MANAGE_SERVICES",
    "VIEW_CUSTOMERS",
    "MANAGE_NO_SHOW",
    "VIEW_FINANCES",
    "ISSUE_REFUNDS",
    "EXPORT_DATA",
    "MANAGE_SETTINGS",
    "MANAGE_COMMUNICATIONS",
];

const staffWith = (permissions: Permission[], barber = false): CurrentUserWithStaff => ({
    id: "s",
    email: "s@x.pl",
    firstName: "S",
    lastName: "S",
    fullName: "S S",
    role: "STAFF",
    isBlocked: false,
    isArchived: false,
    customPermissions: permissions,
    staffRole: null,
    barber: barber ? { id: "b", name: "B", role: "Barber" } : null,
});

describe("Menu panelu = strony, do których pracownik ma dostęp", () => {
    it.each(ALL.map((p) => [p]))("tylko %s: w menu dokładnie strony wpuszczające to uprawnienie", (permission) => {
        const visible = getFilteredNavItems({ user: staffWith([permission]), isDev: true }).map((i) => i.href).sort();
        const allowed = Object.entries(PAGE_ACCESS)
            .filter(([, perms]) => perms.includes(permission))
            .map(([href]) => href)
            .sort();
        expect(visible).toEqual(allowed);
    });

    it("pracownik bez uprawnień: pusto (barber widzi tylko „Mój Fotel”), bez generatora", () => {
        expect(getFilteredNavItems({ user: staffWith([]), isDev: true })).toEqual([]);
        expect(getFilteredNavItems({ user: staffWith([], true), isBarber: true, isDev: true }).map((i) => i.href)).toEqual(["/staff/my-chair"]);
    });
});
