"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { BrandMarkIcon, BrandName } from "@/lib/ui/BrandMark";
import { Avatar } from "@/lib/ui/Avatar";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { usePathname, useRouter } from "next/navigation";
import { Bell, User, LogOut, Settings, CalendarDays, ChevronDown, Menu, X, CreditCard, ShieldCheck, Scissors } from "lucide-react";
import { logoutUser } from "../actions/auth";
import NotificationBell from "./NotificationBell";

interface NavBarProps {
    user: {
        id?: string;
        firstName: string;
        fullName: string;
        email: string | null;
        avatarUrl?: string | null;
        role?: string | null;
    } | null;
    unreadNotificationsCount?: number;
    isVip?: boolean;
    hasActiveServicePromo?: boolean;
    hasActiveMembershipPromo?: boolean;
}

/**
 * Pasek nawigacji strony: logo, linki z oznaczeniem trwających promocji, dzwonek powiadomień, przycisk rezerwacji
 * i menu konta z plakietką VIP (na telefonie menu z linkami i wylogowaniem).
 * @param props - Zalogowany użytkownik (albo null), liczba nieprzeczytanych powiadomień, członkostwo VIP i aktywne promocje.
 * @returns Pasek nawigacji.
 */
export default function NavBar({
    user,
    unreadNotificationsCount = 0,
    isVip = false,
    hasActiveServicePromo = false,
    hasActiveMembershipPromo = false,
}: NavBarProps) {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const pathname = usePathname();
    const router = useRouter();

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsMenuOpen(false);
            }
        }

        if (isMenuOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [isMenuOpen]);

    useEffect(() => {
        if (!isMenuOpen && !isMobileMenuOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            setIsMenuOpen(false);
            setIsMobileMenuOpen(false);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [isMenuOpen, isMobileMenuOpen]);

    async function handleLogout() {
        setIsMenuOpen(false);
        setIsMobileMenuOpen(false);
        await logoutUser();
        router.push("/");
        router.refresh();
    }

    const getLinkClass = (path: string) => {
        const baseClass = "font-headline font-bold tracking-tight transition-all pb-1 text-lg";
        const activeClass = "text-primary border-b-2 border-primary";
        const inactiveClass = "text-on-surface/70 hover:text-primary border-b-2 border-transparent";

        return `${baseClass} ${pathname === path ? activeClass : inactiveClass}`;
    };

    const getMobileLinkClass = (path: string) => {
        const baseClass = "font-headline font-bold tracking-tight transition-all py-3 px-4 rounded-xl block text-sm";
        const activeClass = "text-primary bg-primary/10";
        const inactiveClass = "text-on-surface/70 hover:text-primary hover:bg-surface-variant/20";

        return `${baseClass} ${pathname === path ? activeClass : inactiveClass}`;
    };

    const bookingHref = user ? "/reservations" : "/login?redirect=/reservations";

    return (
        <nav aria-label="Główna nawigacja" className="sticky top-0 w-full z-50 h-20 bg-background/80 backdrop-blur-md border-b border-primary/15 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.5)]">
            <div className="flex justify-between items-center gap-3 px-4 sm:px-8 h-full max-w-full">
                <Link href="/" aria-label="Fresh Cut — strona główna" className="flex items-center gap-2 sm:gap-3 shrink-0 group focus:outline-none select-none">
                    <BrandMarkIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 text-primary transition-transform duration-300 group-hover:scale-[1.02]" />

                    <BrandName shine className="text-xl sm:text-2xl font-black tracking-tighter font-headline block whitespace-nowrap" />
                </Link>

                <div className="hidden xl:flex items-center gap-8">
                    <Link className={getLinkClass("/")} href="/">STRONA GŁÓWNA</Link>
                    <Link className={`${getLinkClass("/services")} relative inline-flex items-center`} href="/services">
                        <span>USŁUGI</span>
                        {hasActiveServicePromo && (
                            <span className="absolute -top-1.5 -right-2 z-10 w-4 h-4 rounded-full bg-danger-solid text-on-danger text-xs leading-none font-black flex items-center justify-center shadow-md shadow-danger/40 ring-1 ring-background/50 animate-pulse" title="Aktywne promocje na usługi" aria-label="Aktywne promocje na usługi">%</span>
                        )}
                    </Link>
                    <Link className={getLinkClass("/barbers")} href="/barbers">BARBERZY</Link>
                    <Link className={getLinkClass("/portfolio")} href="/portfolio">PORTFOLIO</Link>
                    <Link className={`${getLinkClass("/membership")} relative inline-flex items-center`} href="/membership">
                        <span>CZŁONKOSTWO</span>
                        {hasActiveMembershipPromo && (
                            <span className="absolute -top-1.5 -right-2 z-10 w-4 h-4 rounded-full bg-danger-solid text-on-danger text-xs leading-none font-black flex items-center justify-center shadow-md shadow-danger/40 ring-1 ring-background/50 animate-pulse" title="Aktywne promocje na członkostwo" aria-label="Aktywne promocje na członkostwo">%</span>
                        )}
                    </Link>
                    <Link className={getLinkClass("/contact")} href="/contact">KONTAKT</Link>
                </div>

                <div className="flex items-center gap-3 sm:gap-6">
                    <div className="flex items-center gap-2 sm:gap-4 text-on-surface/70">
                        {user && (
                            <NotificationBell initialUnreadCount={unreadNotificationsCount} />

                        )}

                        {user ? (
                            <div className="relative" ref={menuRef}>
                                <button
                                    type="button"
                                    onClick={() => setIsMenuOpen((prev) => !prev)}
                                    aria-label={isVip ? "Menu konta, członek Klubu VIP" : "Menu konta"}
                                    aria-haspopup="menu"
                                    aria-expanded={isMenuOpen}
                                    className="flex items-center gap-2.5 p-1.5 rounded-full hover:bg-surface-container-high transition-colors cursor-pointer select-none focus:outline-none"
                                >
                                    <Avatar seed={user.id}
                                        src={user.avatarUrl}
                                        name={user.firstName}
                                        size="md"
                                    />
                                    <span className="text-sm font-semibold text-on-surface hidden sm:inline">
                                        {user.firstName}
                                    </span>
                                    {isVip && <StatusBadge tone="primary" hideDot className="shrink-0">VIP</StatusBadge>}
                                    <ChevronDown
                                        className={`w-4 h-4 text-on-surface-variant/40 transition-transform duration-200 ${isMenuOpen ? "rotate-180 text-primary" : ""
                                            }`}
                                    />
                                </button>

                                <div
                                    className={`absolute right-0 mt-2 w-56 rounded-xl bg-surface-container border border-surface-container-high shadow-2xl p-1.5 z-50 transition-all duration-150 ease-out origin-top-right ${isMenuOpen
                                        ? "opacity-100 scale-100 translate-y-0 pointer-events-auto"
                                        : "opacity-0 scale-95 -translate-y-2 pointer-events-none"
                                        }`}
                                >
                                    <div className="space-y-0.5">
                                        {user.role === "ADMIN" && (
                                            <Link
                                                href="/admin"
                                                onClick={() => setIsMenuOpen(false)}
                                                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold text-primary bg-primary/15 hover:bg-primary/25 border border-primary/40 transition-colors mb-1.5 shadow-sm"
                                            >
                                                <ShieldCheck className="w-4 h-4 text-primary" />
                                                <span>Panel Administratora</span>
                                            </Link>
                                        )}
                                        {user.role === "STAFF" && (
                                            <Link
                                                href="/staff"
                                                onClick={() => setIsMenuOpen(false)}
                                                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold text-warning-fg bg-warning/15 hover:bg-warning/25 border border-warning/40 transition-colors mb-1.5 shadow-sm"
                                            >
                                                <Scissors className="w-4 h-4 text-warning" />
                                                <span>Panel Pracownika</span>
                                            </Link>
                                        )}
                                        <div className="space-y-0.5">
                                        <Link
                                            href="/profile"
                                            onClick={() => setIsMenuOpen(false)}
                                            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-on-surface/80 hover:text-primary hover:bg-surface-container-high transition-colors"
                                        >
                                            <User className="w-4 h-4 text-on-surface-variant/50" />
                                            <span>Mój profil</span>
                                        </Link>

                                        <Link
                                            href="/profile/appointments"
                                            onClick={() => setIsMenuOpen(false)}
                                            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-on-surface/80 hover:text-primary hover:bg-surface-container-high transition-colors"
                                        >
                                            <CalendarDays className="w-4 h-4 text-on-surface-variant/50" />
                                            <span>Moje wizyty</span>
                                        </Link>

                                        <Link
                                            href="/profile/notifications"
                                            onClick={() => setIsMenuOpen(false)}
                                            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-on-surface/80 hover:text-primary hover:bg-surface-container-high transition-colors"
                                        >
                                            <Bell className="w-4 h-4 text-on-surface-variant/50" />
                                            <span>Wiadomości</span>
                                        </Link>
                                        </div>

                                        <Link
                                            href="/profile/billing"
                                            onClick={() => setIsMenuOpen(false)}
                                            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-on-surface/80 hover:text-primary hover:bg-surface-container-high transition-colors"
                                        >
                                            <CreditCard className="w-4 h-4 text-on-surface-variant/50" />
                                            <span>Subskrypcje i rozliczenia</span>
                                        </Link>

                                        <Link
                                            href="/profile/settings"
                                            onClick={() => setIsMenuOpen(false)}
                                            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-on-surface/80 hover:text-primary hover:bg-surface-container-high transition-colors"
                                        >
                                            <Settings className="w-4 h-4 text-on-surface-variant/50" />
                                            <span>Ustawienia konta</span>
                                        </Link>
                                    </div>

                                    <div className="pt-1 mt-1 border-t border-surface-container-high">
                                        <button
                                            type="button"
                                            onClick={handleLogout}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-danger-fg hover:bg-danger-bg transition-colors cursor-pointer"
                                        >
                                            <LogOut className="w-4 h-4" aria-hidden />
                                            <span>Wyloguj się</span>
                                        </button>

                                    </div>
                                </div>
                            </div>
                        ) : (
                            <Link
                                href="/login"
                                aria-label="Zaloguj się"
                                className="min-h-11 min-w-11 justify-center hover:text-primary transition-colors p-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <User className="w-5 h-5" aria-hidden />
                                <span className="hidden sm:inline">Zaloguj</span>
                            </Link>
                        )}
                    </div>

                    <Link
                        href={bookingHref}
                        className="hidden xl:block bg-primary text-on-primary px-6 py-2.5 rounded-lg font-headline font-bold text-sm tracking-wide hover:brightness-110 transition-all scale-95 duration-200 ease-in-out text-center"
                    >
                        UMÓW WIZYTĘ
                    </Link>

                    <button
                        onClick={() => { setIsMobileMenuOpen(!isMobileMenuOpen); setIsMenuOpen(false); }}
                        type="button"
                        className="xl:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg text-on-surface-variant hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label={isMobileMenuOpen ? "Zamknij menu" : "Otwórz menu"}
                        aria-expanded={isMobileMenuOpen}
                        aria-controls="mobile-menu"
                    >
                        {isMobileMenuOpen ? <X className="w-6 h-6" aria-hidden /> : <Menu className="w-6 h-6" aria-hidden />}
                    </button>
                </div>
            </div>

            {isMobileMenuOpen && (
                <>
                    <div className="fixed inset-0 top-20 bg-modal-backdrop backdrop-blur-sm z-30 xl:hidden cursor-pointer" onClick={() => setIsMobileMenuOpen(false)}></div>

                    <nav id="mobile-menu" aria-label="Menu mobilne" className="absolute top-full left-0 w-full bg-surface-container border-b border-primary/15 p-4 flex flex-col gap-1.5 z-40 xl:hidden shadow-[0_25px_50px_-12px_rgba(0,0,0,0.8)] animate-in fade-in slide-in-from-top-2 duration-200">
                        <Link className={getMobileLinkClass("/")} href="/" onClick={() => setIsMobileMenuOpen(false)}>STRONA GŁÓWNA</Link>
                        <Link className={`${getMobileLinkClass("/services")} relative flex items-center justify-between`} href="/services" onClick={() => setIsMobileMenuOpen(false)}>
                            <span>USŁUGI</span>
                            {hasActiveServicePromo && (
                                <span className="w-4 h-4 rounded-full bg-danger-solid text-on-danger text-xs leading-none font-black flex items-center justify-center shadow-md shadow-danger/40 ring-1 ring-on-surface/20 animate-pulse" aria-label="Aktywna promocja">%</span>
                            )}
                        </Link>
                        <Link className={getMobileLinkClass("/barbers")} href="/barbers" onClick={() => setIsMobileMenuOpen(false)}>BARBERZY</Link>
                        <Link className={getMobileLinkClass("/portfolio")} href="/portfolio" onClick={() => setIsMobileMenuOpen(false)}>PORTFOLIO</Link>
                        <Link className={`${getMobileLinkClass("/membership")} relative flex items-center justify-between`} href="/membership" onClick={() => setIsMobileMenuOpen(false)}>
                            <span>CZŁONKOSTWO</span>
                            {hasActiveMembershipPromo && (
                                <span className="w-4 h-4 rounded-full bg-danger-solid text-on-danger text-xs leading-none font-black flex items-center justify-center shadow-md shadow-danger/40 ring-1 ring-on-surface/20 animate-pulse" aria-label="Aktywna promocja">%</span>
                            )}
                        </Link>
                        <Link className={getMobileLinkClass("/contact")} href="/contact" onClick={() => setIsMobileMenuOpen(false)}>KONTAKT</Link>

                        {user ? (
                            <div className="pt-2 mt-2 border-t border-outline-variant/15 flex flex-col gap-1">
                                {user.role === "ADMIN" && (
                                    <Link
                                        href="/admin"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="py-3 px-4 rounded-xl text-sm font-headline font-bold text-primary bg-primary/15 hover:bg-primary/25 border border-primary/40 flex items-center gap-2.5 transition-colors"
                                    >
                                        <ShieldCheck className="w-4 h-4 text-primary" aria-hidden />
                                        PANEL ADMINISTRATORA
                                    </Link>
                                )}
                                {user.role === "STAFF" && (
                                    <Link
                                        href="/staff"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="py-3 px-4 rounded-xl text-sm font-headline font-bold text-warning-fg bg-warning/15 hover:bg-warning/25 border border-warning/40 flex items-center gap-2.5 transition-colors"
                                    >
                                        <Scissors className="w-4 h-4 text-warning" aria-hidden />
                                        PANEL PRACOWNIKA
                                    </Link>
                                )}
                                <button
                                    onClick={handleLogout}
                                    className="w-full text-left py-3 px-4 rounded-xl text-sm font-headline font-bold text-danger-fg hover:bg-danger-bg transition-all flex items-center gap-2 cursor-pointer mt-1"
                                >
                                    <LogOut className="w-4 h-4" /> WYLOGUJ SIĘ
                                </button>

                            </div>
                        ) : (
                            <div className="pt-2 mt-2 border-t border-outline-variant/15">
                                <Link
                                    className={getMobileLinkClass("/login")}
                                    href="/login"
                                    onClick={() => setIsMobileMenuOpen(false)}
                                >
                                    ZALOGUJ SIĘ
                                </Link>
                            </div>
                        )}

                        <Link
                            href={bookingHref}
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="bg-primary text-on-primary px-6 py-3.5 rounded-xl font-headline font-black text-sm tracking-widest hover:brightness-110 transition-all text-center mt-3 w-full block shadow-lg"
                        >
                            UMÓW WIZYTĘ
                        </Link>
                    </nav>
                </>
            )}
        </nav>
    );
}