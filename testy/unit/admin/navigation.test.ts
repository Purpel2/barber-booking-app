import { describe, it, expect } from "vitest";
import {
    ADMIN_NAV_ITEMS,
    NAV_GROUPS,
    getFilteredNavItems,
    getGroupedNavItems,
    getMobilePrimaryNavItems,
    navViewerToUser,
    resolveActiveGroup,
    resolveNavMatch,
} from "@/lib/admin/nav";
import { formatBadgeCount, formatMinutesToNext, summarizeGroupBadges } from "@/lib/admin/nav-badges";
import type { CurrentUserWithStaff } from "@/lib/auth/permissions";

describe("Nawigacja panelu: 6 grup, 17 widoków, liczniki", () => {
    const adminUser: CurrentUserWithStaff = {
        id: "admin-1",
        email: "admin@freshcut.pl",
        firstName: "Adam",
        lastName: "Admin",
        fullName: "Adam Admin",
        role: "ADMIN",
        isBlocked: false,
        isArchived: false,
        customPermissions: [],
    };

    const barberStaff: CurrentUserWithStaff = {
        id: "staff-1",
        email: "barber@freshcut.pl",
        firstName: "Bartek",
        lastName: "Fryzjer",
        fullName: "Bartek Fryzjer",
        role: "STAFF",
        isBlocked: false,
        isArchived: false,
        customPermissions: [],
        staffRole: {
            id: "role-1",
            name: "Barber",
            isProvider: true,
            color: "#e9c176",
            permissions: ["VIEW_SALON_CALENDAR"],
        },
        barber: { id: "b-1", name: "Bartek", role: "Barber" },
    };

    it("zachowuje 18 widoków biznesowych + narzędzia deweloperskie", () => {
        expect(ADMIN_NAV_ITEMS.filter((it) => !it.devOnly)).toHaveLength(18);
        expect(ADMIN_NAV_ITEMS.find((it) => it.id === "nav-portfolio")?.href).toBe("/admin/portfolio");
        expect(ADMIN_NAV_ITEMS.some((it) => it.href.startsWith("/admin/inventory"))).toBe(false);
        expect(ADMIN_NAV_ITEMS.filter((it) => it.devOnly).map((it) => it.id)).toEqual(["nav-generator"]);
    });

    it("definiuje 6 grup w ustalonej kolejności; tylko DZIŚ jest niezwijalne", () => {
        expect(NAV_GROUPS.map((g) => g.id)).toEqual(["DZIŚ", "KLIENCI", "SPRZEDAŻ I FINANSE", "OFERTA", "ZESPÓŁ", "SYSTEM"]);
        expect(NAV_GROUPS.filter((g) => !g.collapsible).map((g) => g.id)).toEqual(["DZIŚ"]);
    });

    it("administrator bez profilu barbera nie widzi 'Mój Fotel'", () => {
        const ids = getFilteredNavItems({ user: adminUser, isDev: false }).map((it) => it.id);
        expect(ids).toContain("nav-dashboard");
        expect(ids).toContain("nav-settings");
        expect(ids).not.toContain("nav-my-chair");
        expect(ids).not.toContain("nav-generator");
    });

    it("barber widzi 'Mój Fotel' i tylko widoki z uprawnień roli", () => {
        const ids = getFilteredNavItems({ user: barberStaff, isDev: false }).map((it) => it.id);
        expect(ids).toEqual(["nav-dashboard", "nav-calendar", "nav-reservations", "nav-my-chair"]);
    });

    it("ukrywa grupy bez dostępnych elementów", () => {
        const grouped = getGroupedNavItems({ user: barberStaff, isDev: false });
        expect(grouped["DZIŚ"]).toHaveLength(4);
        expect(grouped["SYSTEM"]).toHaveLength(0);
        expect(grouped["ZESPÓŁ"]).toHaveLength(0);
    });

    it("NavViewer (uprawnienia efektywne z serwera) daje ten sam wynik co pełny użytkownik", () => {
        const viewerUser = navViewerToUser({ role: "STAFF", permissions: ["VIEW_SALON_CALENDAR"], isBarber: true });
        const ids = getFilteredNavItems({ user: viewerUser, isBarber: true, isDev: false }).map((it) => it.id);
        expect(ids).toEqual(["nav-dashboard", "nav-calendar", "nav-reservations", "nav-my-chair"]);
    });

    it("pasek mobilny: Pulpit, Kalendarz, Klienci (Walk-in i Więcej renderuje komponent)", () => {
        expect(getMobilePrimaryNavItems({ user: adminUser }).map((it) => it.id)).toEqual([
            "nav-dashboard",
            "nav-calendar",
            "nav-users",
        ]);
    });

    it("dopasowuje URL do najdłuższej ścieżki i wyznacza aktywną grupę", () => {
        expect(resolveNavMatch("/admin/calendar")?.label).toBe("Kalendarz");
        expect(resolveNavMatch("/admin/users/123-abc")?.label).toBe("Baza Klientów");
        expect(resolveNavMatch("/admin")?.label).toBe("Pulpit");
        expect(resolveNavMatch("/admin/services/promotions")?.label).toBe("Promocje");
        expect(resolveNavMatch("/admin/staff/roles")?.label).toBe("Role i Uprawnienia");

        const items = getFilteredNavItems({ user: adminUser, isDev: false });
        expect(resolveActiveGroup("/admin/services/promotions", items)).toBe("OFERTA");
        expect(resolveActiveGroup("/admin/transactions", items)).toBe("SPRZEDAŻ I FINANSE");
    });

    it("formatuje liczniki: limit 9+, minuty do klienta, suma zwiniętej grupy", () => {
        expect(formatBadgeCount(3)).toBe("3");
        expect(formatBadgeCount(10)).toBe("9+");
        expect(formatMinutesToNext(12.4)).toBe("12'");
        expect(formatMinutesToNext(65)).toBe("1h 05'");
        expect(
            summarizeGroupBadges([
                { kind: "count", value: 2 },
                { kind: "text", value: "12'" },
                { kind: "dot", title: "x" },
                undefined,
                { kind: "count", value: 4 },
            ])
        ).toEqual({ count: 6, hasDot: true });
    });
});
