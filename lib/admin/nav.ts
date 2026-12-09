import type { ComponentType } from "react";
import {
    LayoutDashboard,
    CalendarDays,
    ClipboardList,
    Armchair,
    Users,
    KeyRound,
    Scissors,
    Percent,
    TicketPercent,
    Sparkles,
    UserCheck,
    MessageSquareQuote,
    Images,
    MessageSquare,
    Receipt,
    TrendingUp,
    Settings2,
    ShieldCheck,
    FlaskConical,
} from "lucide-react";
import type { Permission } from "@prisma/client";
import { hasPermission, type CurrentUserWithStaff } from "@/lib/auth/has-permission";
import { isDevEnvironment } from "@/lib/env/dev-guard";
import type { NavBadgeKey } from "@/lib/admin/nav-badges";

export type NavGroup = "DZIŚ" | "KLIENCI" | "SPRZEDAŻ I FINANSE" | "OFERTA" | "ZESPÓŁ" | "SYSTEM";

export interface NavGroupDefinition {
    id: NavGroup;
    label: string;
    collapsible: boolean;
}

export const NAV_GROUPS: NavGroupDefinition[] = [
    { id: "DZIŚ", label: "Dziś", collapsible: false },
    { id: "KLIENCI", label: "Klienci", collapsible: true },
    { id: "SPRZEDAŻ I FINANSE", label: "Sprzedaż i finanse", collapsible: true },
    { id: "OFERTA", label: "Oferta", collapsible: true },
    { id: "ZESPÓŁ", label: "Zespół", collapsible: true },
    { id: "SYSTEM", label: "System", collapsible: true },
];

export const NAV_GROUPS_ORDER: NavGroup[] = NAV_GROUPS.map((g) => g.id);

export interface NavItem {
    id: string;
    label: string;
    href: string;
    icon: ComponentType<{ className?: string }>;
    group: NavGroup;
    exact?: boolean;
    requiredPermission?: Permission;
    /** Wystarczy jedno z uprawnień (strona wpuszcza każde z nich). */
    requiredAnyOf?: Permission[];
    devOnly?: boolean;
    /** Tylko konto administratora (np. narzędzia deweloperskie chronione `assertAdmin`). */
    adminOnly?: boolean;
    barberOnly?: boolean;
    badgeKey?: NavBadgeKey;
    description?: string;
}

export const ADMIN_NAV_ITEMS: NavItem[] = [
    {
        id: "nav-dashboard",
        label: "Pulpit",
        href: "/admin",
        icon: LayoutDashboard,
        group: "DZIŚ",
        exact: true,
        requiredPermission: "VIEW_SALON_CALENDAR",
        description: "Tablica operacyjna dnia: wolni barberzy, kasa, wizyty do rozliczenia",
    },
    {
        id: "nav-calendar",
        label: "Kalendarz",
        href: "/admin/calendar",
        icon: CalendarDays,
        group: "DZIŚ",
        requiredPermission: "VIEW_SALON_CALENDAR",
        badgeKey: "calendarUnsettled",
        description: "Grafik rezerwacji, walk-in, rozliczenia i zmiana kasowa",
    },
    {
        id: "nav-reservations",
        label: "Rezerwacje",
        href: "/admin/reservations",
        icon: ClipboardList,
        group: "DZIŚ",
        requiredPermission: "VIEW_SALON_CALENDAR",
        description: "Rejestr rezerwacji: filtry statusu, terminu, barbera i płatności, eksport CSV",
    },
    {
        id: "nav-my-chair",
        label: "Mój Fotel",
        href: "/staff/my-chair",
        icon: Armchair,
        group: "DZIŚ",
        barberOnly: true,
        badgeKey: "myChairNext",
        description: "Twój dzień przy fotelu: kolejni klienci, notatki, zarobki",
    },

    {
        id: "nav-users",
        label: "Baza Klientów",
        href: "/admin/users",
        icon: UserCheck,
        group: "KLIENCI",
        requiredPermission: "VIEW_CUSTOMERS",
        description: "Kartoteki 360°, historia wizyt, no-show i RODO",
    },
    {
        id: "nav-communications",
        label: "Komunikacja",
        href: "/admin/communications",
        icon: MessageSquare,
        group: "KLIENCI",
        requiredPermission: "MANAGE_COMMUNICATIONS",
        badgeKey: "unreadInquiries",
        description: "Wiadomości z formularza, przypomnienia i ogłoszenia",
    },
    {
        id: "nav-cms",
        label: "Opinie i FAQ",
        href: "/admin/cms",
        icon: MessageSquareQuote,
        group: "KLIENCI",
        requiredPermission: "MANAGE_COMMUNICATIONS",
        badgeKey: "pendingReviews",
        description: "Moderacja opinii, odpowiedzi salonu i FAQ",
    },

    {
        id: "nav-transactions",
        label: "Transakcje",
        href: "/admin/transactions",
        icon: Receipt,
        group: "SPRZEDAŻ I FINANSE",
        requiredPermission: "VIEW_FINANCES",
        description: "Księga płatności, płatności dzielone i zwroty",
    },
    {
        id: "nav-reports",
        label: "Raporty",
        href: "/admin/reports",
        icon: TrendingUp,
        group: "SPRZEDAŻ I FINANSE",
        requiredPermission: "VIEW_FINANCES",
        badgeKey: "cashShiftStale",
        description: "Obrót, rankingi usług i barberów, prowizje, historia zmian kasowych",
    },

    {
        id: "nav-services",
        label: "Usługi",
        href: "/admin/services",
        icon: Scissors,
        group: "OFERTA",
        exact: true,
        requiredPermission: "MANAGE_SERVICES",
        description: "Cennik, czasy trwania, bufory i ceny per barber",
    },
    {
        id: "nav-promotions",
        label: "Promocje",
        href: "/admin/services/promotions",
        icon: Percent,
        group: "OFERTA",
        requiredPermission: "MANAGE_SERVICES",
        description: "Rabaty czasowe i kampanie promocyjne",
    },
    {
        id: "nav-discount-codes",
        label: "Kody rabatowe",
        href: "/admin/discount-codes",
        icon: TicketPercent,
        group: "OFERTA",
        requiredPermission: "MANAGE_SERVICES",
        description: "Kody do rezerwacji online: ogólne i dedykowane klientom",
    },
    {
        id: "nav-membership",
        label: "Klub VIP",
        href: "/admin/membership",
        icon: Sparkles,
        group: "OFERTA",
        requiredPermission: "MANAGE_SERVICES",
        description: "Pakiety VIP, limity i korzyści członków",
    },

    {
        id: "nav-staff",
        label: "Pracownicy i Grafiki",
        href: "/admin/staff",
        icon: Users,
        group: "ZESPÓŁ",
        exact: true,
        requiredAnyOf: ["MANAGE_STAFF", "MANAGE_SCHEDULES"],
        description: "Kadra, grafiki, urlopy, przerwy i zastępstwa",
    },
    {
        id: "nav-roles",
        label: "Role i Uprawnienia",
        href: "/admin/staff/roles",
        icon: KeyRound,
        group: "ZESPÓŁ",
        requiredPermission: "MANAGE_STAFF",
        description: "Role pracownicze, matryca uprawnień i zaproszenia",
    },
    {
        id: "nav-portfolio",
        label: "Portfolio",
        href: "/admin/portfolio",
        icon: Images,
        group: "ZESPÓŁ",
        requiredPermission: "MANAGE_COMMUNICATIONS",
        badgeKey: "pendingPortfolio",
        description: "Zdjęcia prac barberów – publikacja na stronie",
    },

    {
        id: "nav-settings",
        label: "Ustawienia",
        href: "/admin/settings",
        icon: Settings2,
        group: "SYSTEM",
        requiredPermission: "MANAGE_SETTINGS",
        description: "Godziny otwarcia, święta, blokady i zasady rezerwacji",
    },
    {
        id: "nav-audit",
        label: "Dziennik Audytu",
        href: "/admin/audit",
        icon: ShieldCheck,
        group: "SYSTEM",
        requiredPermission: "MANAGE_SETTINGS",
        description: "Rejestr operacji wrażliwych i bezpieczeństwa",
    },
    {
        id: "nav-generator",
        label: "Generator Testowy",
        href: "/admin/generator",
        icon: FlaskConical,
        group: "SYSTEM",
        devOnly: true,
        adminOnly: true,
        description: "Narzędzie deweloperskie do generowania danych testowych",
    },
];

export interface NavFilterOptions {
    user?: CurrentUserWithStaff | null;
    isDev?: boolean;
    isBarber?: boolean;
}

export interface NavViewer {
    role: CurrentUserWithStaff["role"];
    permissions: Permission[];
    isBarber: boolean;
}

/** Konwertuje NavViewer do kształtu akceptowanego przez hasPermission. */
export function navViewerToUser(viewer: NavViewer): CurrentUserWithStaff {
    return {
        id: "nav-viewer",
        email: "",
        firstName: "",
        lastName: "",
        fullName: "",
        role: viewer.role,
        isBlocked: false,
        isArchived: false,
        customPermissions: viewer.permissions,
        staffRole: null,
    };
}

/**
 * Filtruje elementy nawigacji w oparciu o rolę (w tym pozycje tylko dla administratora), uprawnienia, profil barbera oraz środowisko.
 */
export function getFilteredNavItems(options?: NavFilterOptions): NavItem[] {
    const isDev = options?.isDev ?? isDevEnvironment();
    const user = options?.user;
    const isBarber = options?.isBarber ?? Boolean(user?.barber);

    return ADMIN_NAV_ITEMS.filter((item) => {
        if (item.devOnly && !isDev) return false;
        if (item.adminOnly && user?.role !== "ADMIN") return false;
        if (item.barberOnly && !isBarber) return false;
        if (item.requiredPermission) {
            if (!user || !hasPermission(user, item.requiredPermission)) return false;
        }
        if (item.requiredAnyOf) {
            if (!user || !item.requiredAnyOf.some((p) => hasPermission(user, p))) return false;
        }
        return true;
    });
}

/**
 * Zwraca elementy pogrupowane według sekcji. Grupy bez dostępnych elementów mają pustą listę
 * (komponenty je ukrywają).
 */
export function getGroupedNavItems(options?: NavFilterOptions): Record<NavGroup, NavItem[]> {
    const grouped = Object.fromEntries(NAV_GROUPS_ORDER.map((g) => [g, [] as NavItem[]])) as Record<NavGroup, NavItem[]>;
    for (const item of getFilteredNavItems(options)) {
        grouped[item.group].push(item);
    }
    return grouped;
}

/**
 * Pozycje linków dolnego paska mobilnego: Pulpit, Kalendarz, Klienci.
 * Przycisk akcji Walk-in i "Więcej" renderuje sam komponent paska.
 */
export function getMobilePrimaryNavItems(options?: NavFilterOptions): NavItem[] {
    const available = getFilteredNavItems(options);
    return ["nav-dashboard", "nav-calendar", "nav-users"]
        .map((id) => available.find((it) => it.id === id))
        .filter((it): it is NavItem => Boolean(it));
}

/** Czy pozycja nawigacji jest aktywna dla bieżącej ścieżki. */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(item.href + "/");
}

/**
 * Wyszukuje pozycję nawigacji dla danego URL (breadcrumbs i nagłówki).
 * Preferuje najdłuższe dopasowanie (np. /admin/services/promotions → Promocje, nie Usługi).
 */
export function resolveNavMatch(pathname: string): NavItem | undefined {
    const exact = ADMIN_NAV_ITEMS.find((it) => it.exact && it.href === pathname);
    if (exact) return exact;
    return ADMIN_NAV_ITEMS.filter(
        (it) => !it.exact && (pathname === it.href || pathname.startsWith(it.href + "/"))
    ).sort((a, b) => b.href.length - a.href.length)[0];
}

/** Grupa zawierająca aktywną trasę (zawsze rozwinięta). */
export function resolveActiveGroup(pathname: string, items: NavItem[]): NavGroup | null {
    const match = items
        .filter((it) => isNavItemActive(it, pathname))
        .sort((a, b) => b.href.length - a.href.length)[0];
    return match?.group ?? null;
}
