import { Bell, CalendarDays, Images, Scissors, Settings, type LucideIcon } from "lucide-react";

export interface StaffNavItem {
    id: "my-chair" | "schedule" | "portfolio" | "notifications" | "settings";
    href: string;
    label: string;
    shortLabel: string;
    icon: LucideIcon;
    mobile: boolean;
    barberOnly?: boolean;
    badge?: "unread";
}

export const STAFF_NAV: readonly StaffNavItem[] = [
    { id: "my-chair", href: "/staff/my-chair", label: "Mój fotel", shortLabel: "Fotel", icon: Scissors, mobile: true },
    { id: "schedule", href: "/staff/schedule", label: "Grafik", shortLabel: "Grafik", icon: CalendarDays, mobile: true },
    { id: "portfolio", href: "/staff/portfolio", label: "Moje portfolio", shortLabel: "Portfolio", icon: Images, mobile: true, barberOnly: true },
    { id: "notifications", href: "/staff/notifications", label: "Powiadomienia", shortLabel: "Powiadomienia", icon: Bell, mobile: true, badge: "unread" },
    { id: "settings", href: "/staff/settings", label: "Ustawienia", shortLabel: "Ustawienia", icon: Settings, mobile: false },
];

export const FOCUS_CHAIR_PATH = "/staff/chair";

/** Pozycje nawigacji stanowiska (pozycje tylko dla barberów ukryte dla pozostałych). */
export function getStaffNav(viewer: { isBarber: boolean }): StaffNavItem[] {
    return STAFF_NAV.filter((i) => !i.barberOnly || viewer.isBarber);
}

/** Czy pozycja nawigacji stanowiska jest aktywna dla bieżącej ścieżki. */
export function isStaffNavActive(pathname: string, href: string): boolean {
    return pathname === href || pathname.startsWith(`${href}/`);
}

/** Czy ścieżka to tryb fotela. */
export function isFocusChairPath(pathname: string): boolean {
    return isStaffNavActive(pathname, FOCUS_CHAIR_PATH);
}
