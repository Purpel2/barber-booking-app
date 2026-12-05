"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CalendarDays, Plus, Settings, User, type LucideIcon } from "lucide-react";

interface ClientBottomNavProps {
    unreadCount: number;
}

interface Tab {
    href: string;
    label: string;
    icon: LucideIcon;
    exact?: boolean;
}

const LEFT: Tab[] = [
    { href: "/profile", label: "Profil", icon: User, exact: true },
    { href: "/profile/appointments", label: "Wizyty", icon: CalendarDays },
];
const RIGHT: Tab[] = [
    { href: "/profile/notifications", label: "Wiadomości", icon: Bell },
    { href: "/profile/settings", label: "Ustawienia", icon: Settings },
];

const HIDDEN_ON = ["/reservations"];

/**
 * Dolny pasek klienta na telefonie (< lg): Profil, Wizyty, złoty przycisk rezerwacji, Wiadomości z licznikiem i Ustawienia.
 * Na końcu treści rezerwowane jest miejsce (ClientBottomNavSpacer), żeby pasek jej nie zasłaniał.
 */
export default function ClientBottomNav({ unreadCount }: ClientBottomNavProps) {
    const pathname = usePathname() ?? "";
    if (HIDDEN_ON.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;

    const isActive = (t: Tab) => (t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`));

    const renderTab = (t: Tab) => {
        const active = isActive(t);
        const Icon = t.icon;
        const showBadge = t.href === "/profile/notifications" && unreadCount > 0;
        return (
            <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                aria-label={showBadge ? `${t.label} (${unreadCount} nieprzeczytanych)` : undefined}
                className={`relative flex flex-col items-center justify-center min-h-13 px-1 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? "text-primary font-bold" : "text-on-surface-variant hover:text-on-surface"
                    }`}
            >
                <span className={`relative p-1 rounded-lg ${active ? "bg-primary/15" : ""}`}>
                    <Icon className="w-5 h-5" aria-hidden />
                    {showBadge && (
                        <span aria-hidden className="absolute -top-1.5 -right-2.5 min-w-4.5 h-4.5 px-1 rounded-full bg-danger-solid text-on-danger text-xs leading-none font-bold tabular-nums inline-flex items-center justify-center">
                            {unreadCount > 9 ? "9+" : unreadCount}
                        </span>
                    )}
                </span>
                <span className="text-xs tracking-tight mt-0.5 truncate max-w-19">{t.label}</span>
            </Link>
        );
    };

    return (
        <nav
            aria-label="Nawigacja konta"
            className="fixed bottom-0 inset-x-0 z-40 xl:hidden bg-surface-container/95 backdrop-blur-md border-t border-surface-container-high/80 px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl select-none"
        >
            <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
                {LEFT.map(renderTab)}
                <Link
                    href="/reservations"
                    aria-label="Umów wizytę"
                    className="flex flex-col items-center justify-center min-h-13 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <span className="w-12 h-12 -mt-5 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-lg shadow-primary/30 border-4 border-surface-container">
                        <Plus className="w-6 h-6" strokeWidth={2.75} aria-hidden />
                    </span>
                    <span className="text-xs tracking-tight text-primary font-bold">Umów</span>
                </Link>
                {RIGHT.map(renderTab)}
            </div>
        </nav>
    );
}

/** Miejsce pod paskiem na końcu strony (tylko < lg i tylko tam, gdzie pasek jest widoczny). */
export function ClientBottomNavSpacer() {
    const pathname = usePathname() ?? "";
    if (HIDDEN_ON.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
    return <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))] xl:hidden shrink-0" />;
}
