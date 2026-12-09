"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useScrollLock } from "@/lib/ui/scroll-lock";
import Link from "next/link";
import { BrandMarkIcon, BrandName } from "@/lib/ui/BrandMark";
import { Avatar } from "@/lib/ui/Avatar";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { usePathname, useRouter } from "next/navigation";
import { Bell, User, LogOut, Settings, CalendarDays, ChevronDown, ChevronRight, Menu, X, CreditCard, ShieldCheck, Scissors, Users, Images, Crown, MessageCircle, House, type LucideIcon } from "lucide-react";
import { logoutUser } from "../actions/auth";
import NotificationBell from "./NotificationBell";

const MOBILE_LINKS: { href: string; label: string; icon: LucideIcon; promo?: "services" | "membership" }[] = [
    { href: "/", label: "Strona główna", icon: House },
    { href: "/services", label: "Usługi", icon: Scissors, promo: "services" },
    { href: "/barbers", label: "Barberzy", icon: Users },
    { href: "/portfolio", label: "Portfolio", icon: Images },
    { href: "/membership", label: "Członkostwo", icon: Crown, promo: "membership" },
    { href: "/contact", label: "Kontakt", icon: MessageCircle },
];

interface NavBarProps {
    user: {
        id?: string;
        firstName: string;
        fullName: string;
        email: string | null;
        avatarUrl?: string | null;
        role?: string | null;
        /** Pracownik z uprawnieniami panelu (albo administrator) – pokazuje wejście do „Zarządzania salonem”. */
        canOpenAdmin?: boolean;
    } | null;
    unreadNotificationsCount?: number;
    isVip?: boolean;
    vipPlanName?: string | null;
    hasActiveServicePromo?: boolean;
    hasActiveMembershipPromo?: boolean;
}

/**
 * Pasek nawigacji strony: logo, linki z oznaczeniem trwających promocji, dzwonek powiadomień, przycisk rezerwacji
 * i menu konta z plakietką VIP. Na telefonie wysuwany z prawej panel: karta konta z nazwą pakietu, podstrony, rezerwacja,
 * wejście do panelu i wylogowanie.
 * @param props - Zalogowany użytkownik (albo null), liczba nieprzeczytanych powiadomień, członkostwo VIP z nazwą pakietu i aktywne promocje.
 * @returns Pasek nawigacji.
 */
export default function NavBar({
    user,
    unreadNotificationsCount = 0,
    isVip = false,
    vipPlanName = null,
    hasActiveServicePromo = false,
    hasActiveMembershipPromo = false,
}: NavBarProps) {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const pathname = usePathname();
    const router = useRouter();
    useScrollLock(isMobileMenuOpen);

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

    const bookingHref = user ? "/reservations" : "/login?redirect=/reservations";

    return (
        <nav aria-label="Główna nawigacja" className="sticky top-0 w-full z-50 h-20 bg-background/80 backdrop-blur-md border-b border-primary/15 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.5)]">
            <div className="flex justify-between items-center gap-3 px-4 sm:px-8 h-full max-w-full">
                <Link href="/" aria-label="Fresh Cut – strona główna" className="flex items-center gap-2 sm:gap-3 shrink-0 group focus:outline-none select-none">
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
                                                <span>Panel administratora</span>
                                            </Link>
                                        )}
                                        {user.role === "STAFF" && user.canOpenAdmin && (
                                            <Link
                                                href="/admin"
                                                onClick={() => setIsMenuOpen(false)}
                                                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold text-primary bg-primary/15 hover:bg-primary/25 border border-primary/40 transition-colors mb-1.5 shadow-sm"
                                            >
                                                <ShieldCheck className="w-4 h-4 text-primary" />
                                                <span>Zarządzanie salonem</span>
                                            </Link>
                                        )}
                                        {user.role === "STAFF" && (
                                            <Link
                                                href="/staff"
                                                onClick={() => setIsMenuOpen(false)}
                                                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold text-warning-fg bg-warning/15 hover:bg-warning/25 border border-warning/40 transition-colors mb-1.5 shadow-sm"
                                            >
                                                <Scissors className="w-4 h-4 text-warning" />
                                                <span>Panel pracownika</span>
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
                        className="hidden xl:inline-flex bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary px-6 py-2.5 rounded-xl font-headline font-bold text-sm tracking-wide transition-all duration-200 ease-in-out text-center min-h-11 items-center justify-center"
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

            {isMobileMenuOpen &&
                createPortal(
                    <div className="xl:hidden">
                        <div
                            className="fixed inset-0 z-60 bg-modal-backdrop backdrop-blur-sm animate-in fade-in duration-200 cursor-pointer"
                            onClick={() => setIsMobileMenuOpen(false)}
                            aria-hidden
                        />
                        <nav
                            id="mobile-menu"
                            aria-label="Menu mobilne"
                            className="fixed inset-y-0 right-0 z-61 w-[86%] max-w-sm bg-surface-container border-l border-primary/15 shadow-2xl flex flex-col px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain animate-in slide-in-from-right duration-200"
                        >
                            <div className="flex items-center justify-between mb-4">
                                <span className="font-headline font-black text-lg text-on-surface">Menu</span>
                                <button
                                    type="button"
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    aria-label="Zamknij menu"
                                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <X className="w-5 h-5" aria-hidden />
                                </button>
                            </div>

                            {user ? (
                                <Link
                                    href="/profile"
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    className="flex items-center gap-3 p-3 rounded-2xl bg-surface-container-high mb-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <Avatar seed={user.id ?? user.email ?? user.fullName} src={user.avatarUrl ?? null} name={user.fullName} size="md" />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-bold text-on-surface truncate">{user.fullName}</span>
                                        <span className={`block text-xs font-bold uppercase tracking-label truncate ${vipPlanName ? "text-primary" : "text-on-surface-variant"}`}>
                                            {vipPlanName ?? "Moje konto"}
                                        </span>
                                    </span>
                                </Link>
                            ) : (
                                <Link
                                    href="/login"
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    className="flex items-center gap-3 p-3 rounded-2xl bg-surface-container-high mb-4 text-sm font-bold text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <span className="w-10 h-10 rounded-full bg-surface-container-highest inline-flex items-center justify-center" aria-hidden>
                                        <User className="w-5 h-5 text-on-surface-variant" />
                                    </span>
                                    Zaloguj się
                                </Link>
                            )}

                            <div className="flex flex-col gap-1">
                                {MOBILE_LINKS.map(({ href, label, icon: Icon, promo }) => {
                                    const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
                                    const showPromo = (promo === "services" && hasActiveServicePromo) || (promo === "membership" && hasActiveMembershipPromo);
                                    return (
                                        <Link
                                            key={href}
                                            href={href}
                                            onClick={() => setIsMobileMenuOpen(false)}
                                            aria-current={active ? "page" : undefined}
                                            className={`relative flex items-center gap-3 min-h-13 px-3 rounded-xl text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                                active ? "bg-primary/10 text-primary" : "text-on-surface hover:bg-surface-container-high"
                                            }`}
                                        >
                                            {active && <span className="absolute left-0 top-3 bottom-3 w-0.75 rounded-full bg-primary" aria-hidden />}
                                            <Icon className={`w-5 h-5 shrink-0 ${active ? "text-primary" : "text-on-surface-variant/70"}`} aria-hidden />
                                            <span>{label}</span>
                                            {showPromo && (
                                                <span className="w-5 h-5 rounded-full bg-danger-solid text-on-danger text-xs leading-none font-black inline-flex items-center justify-center" aria-label="Aktywna promocja">%</span>
                                            )}
                                            <ChevronRight className="w-4 h-4 ml-auto text-on-surface-variant/60" aria-hidden />
                                        </Link>
                                    );
                                })}
                            </div>

                            <div className="mt-auto pt-6 flex flex-col gap-2.5">
                                <Link
                                    href={bookingHref}
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    className="min-h-13 inline-flex items-center justify-center rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-headline font-black text-sm tracking-widest uppercase transition-all shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container"
                                >
                                    Umów wizytę
                                </Link>
                                {user?.role === "ADMIN" && (
                                    <Link
                                        href="/admin"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl border border-primary/45 bg-primary/8 text-primary text-sm font-bold hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <ShieldCheck className="w-4.5 h-4.5" aria-hidden />
                                        Panel administratora
                                    </Link>
                                )}
                                {user?.role === "STAFF" && user.canOpenAdmin && (
                                    <Link
                                        href="/admin"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl border border-primary/45 bg-primary/8 text-primary text-sm font-bold hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <ShieldCheck className="w-4.5 h-4.5" aria-hidden />
                                        Zarządzanie salonem
                                    </Link>
                                )}
                                {user?.role === "STAFF" && (
                                    <Link
                                        href="/staff"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl border border-primary/45 bg-primary/8 text-primary text-sm font-bold hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <Scissors className="w-4.5 h-4.5" aria-hidden />
                                        Panel pracownika
                                    </Link>
                                )}
                                {user && (
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold text-danger-fg hover:bg-danger-bg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <LogOut className="w-4.5 h-4.5" aria-hidden />
                                        Wyloguj się
                                    </button>
                                )}
                            </div>
                        </nav>
                    </div>,
                    document.body
                )}
        </nav>
    );
}