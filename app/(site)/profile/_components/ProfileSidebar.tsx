"use client";

import Link from "next/link";
import { Avatar } from "@/lib/ui/Avatar";
import { usePathname, useRouter } from "next/navigation";
import { User, CalendarDays, Bell, CreditCard, Settings, LogOut } from "lucide-react";
import { logoutUser } from "@/app/actions/auth";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";

interface ProfileSidebarProps {
    user: {
        id?: string;
        fullName: string;
        email: string | null;
        avatarUrl?: string | null;
        isVip: boolean;
        completedCount: number;
    };
}

const navItems = [
    { label: "Mój Profil", href: "/profile", icon: User },
    { label: "Moje Wizyty", href: "/profile/appointments", icon: CalendarDays },
    { label: "Wiadomości", href: "/profile/notifications", icon: Bell },
    { label: "Subskrypcje i rozliczenia", href: "/profile/billing", icon: CreditCard },
    { label: "Ustawienia Konta", href: "/profile/settings", icon: Settings },
];

/**
 * Boczny panel klienta: stała kolumna (nagłówek, przewijana nawigacja, karta konta).
 * Układ profilu ma wysokość okna pod NavBarem i przewija tylko treść, więc nagłówek „Moje konto”
 * nigdy nie wjeżdża pod NavBar.
 *
 * @param props Obiekt właściwości zawierający dane użytkownika.
 * @param props.user Obiekt zawierający dane zalogowanego użytkownika (imię, email, status VIP, wizyty).
 */
export default function ProfileSidebar({ user }: ProfileSidebarProps) {
    const pathname = usePathname();
    const router = useRouter();

    async function handleLogout() {
        await logoutUser();
        router.push("/");
        router.refresh();
    }

    return (
        <aside className="hidden lg:flex flex-col w-72 shrink-0 h-full bg-surface-container-lowest border-r border-surface-container-high/60">
            <div className="px-6 pt-8 pb-4 border-b border-surface-container-high/40 shrink-0">
                <Link href="/profile" className="inline-flex min-h-11 items-center rounded-xl font-headline font-black tracking-tight text-xl text-on-surface hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    Moje konto
                </Link>
            </div>

            <nav aria-label="Panel klienta" className="custom-scrollbar flex-1 min-h-0 overflow-y-auto px-6 py-6">
                <span className="text-xs uppercase text-on-surface-variant/70 tracking-[0.2em] font-bold block mb-3">
                    Nawigacja
                </span>
                <ul className="flex flex-col gap-1.5">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = pathname === item.href;

                        return (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    aria-current={isActive ? "page" : undefined}
                                    className={`flex items-center gap-3.5 min-h-11 px-4 rounded-xl text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container-lowest ${
                                        isActive
                                            ? "bg-primary text-on-primary font-bold shadow-md shadow-primary/20"
                                            : "text-on-surface-variant font-semibold hover:bg-surface-container hover:text-on-surface"
                                    }`}
                                >
                                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-on-primary" : "text-primary"}`} aria-hidden="true" />
                                    <span>{item.label}</span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            </nav>

            <div className="px-6 pt-4 pb-6 border-t border-surface-container-high/60 shrink-0">
                <div className="bg-surface-container p-3 rounded-xl flex items-center justify-between gap-2 border border-surface-container-high/50">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar seed={user.id} src={user.avatarUrl} name={user.fullName} size="lg" shape="rounded" />
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-bold text-on-surface truncate block">{user.fullName}</span>
                                {user.isVip && <StatusBadge tone="primary" hideDot className="shrink-0">VIP</StatusBadge>}
                            </div>
                            <span className="text-xs text-on-surface-variant truncate block">{user.email}</span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleLogout}
                        aria-label="Wyloguj się"
                        title="Wyloguj się"
                        className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg hover:bg-danger/10 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <LogOut className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>
            </div>
        </aside>
    );
}
