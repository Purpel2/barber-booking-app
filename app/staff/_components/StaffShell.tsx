"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ChevronsUpDown, LayoutDashboard, LogOut, Maximize, Settings, UserRound } from "lucide-react";
import { PANEL_SIDE_BTN, PANEL_SIDE_ICON, PANEL_TONE } from "@/lib/ui/buttons";
import { Avatar } from "@/lib/ui/Avatar";
import { BrandMark, BrandMarkIcon } from "@/lib/ui/BrandMark";
import { Sheet } from "@/app/admin/_kit/ui/Sheet";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { logoutUser } from "@/app/actions/auth";
import { getStaffNav, isFocusChairPath, isStaffNavActive, FOCUS_CHAIR_PATH, type StaffNavItem } from "@/lib/staff/nav";
import type { StaffSettings } from "@/lib/staff/settings";
import { useScreenWakeLock, useStationMode } from "../_lib/station-mode";
import { StaffSettingsProvider } from "../_lib/staff-settings-context";
import { FOCUS_RING } from "../_lib/ui";

interface StaffShellProps {
    user: { id: string; fullName: string; avatarUrl: string | null; roleLabel: string };
    unreadCount: number;
    canOpenAdmin: boolean;
    isBarber: boolean;
    canUseChairMode: boolean;
    settings: StaffSettings;
    caption: string;
    children: ReactNode;
}

function UnreadCount({ count, compact = false }: { count: number; compact?: boolean }) {
    if (count <= 0) return null;
    return (
        <span className={`${compact ? "min-w-4 h-4" : "min-w-5 h-5"} text-xs px-1 rounded-full bg-primary text-on-primary font-bold tabular-nums inline-flex items-center justify-center`}>
            {count > 9 ? "9+" : count}
            <span className="sr-only"> nieprzeczytanych</span>
        </span>
    );
}

/**
 * Powłoka stanowiska barbera:
 * - md–xl: pasek ikon 64 px z podpowiedziami, od xl pełny pasek z nazwami,
 * - < md: dolna nawigacja (Fotel, Grafik, Portfolio, Powiadomienia, Konto); Ustawienia w arkuszu konta,
 * - /staff/chair (tryb fotela) renderuje się bez powłoki.
 * Tryb „Stanowisko” utrzymuje ekran włączony (Wake Lock) na wszystkich podstronach.
 */
export function StaffShell(props: StaffShellProps) {
    const pathname = usePathname() ?? "";
    return (
        <StaffSettingsProvider value={props.settings}>
            {isFocusChairPath(pathname) ? props.children : <ShellFrame {...props} pathname={pathname} />}
        </StaffSettingsProvider>
    );
}

function ShellFrame({ user, unreadCount, canOpenAdmin, isBarber, canUseChairMode, caption, children, pathname }: StaffShellProps & { pathname: string }) {
    const router = useRouter();
    const station = useStationMode();
    useScreenWakeLock(station.enabled);
    const [accountOpen, setAccountOpen] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const nav = getStaffNav({ isBarber });

    useEffect(() => {
        if (!menuOpen) return;
        const onPointer = (e: PointerEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
        };
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
        document.addEventListener("pointerdown", onPointer);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onPointer);
            document.removeEventListener("keydown", onKey);
        };
    }, [menuOpen]);

    const logout = async () => {
        await logoutUser();
        router.push("/login");
    };
    const close = () => {
        setMenuOpen(false);
        setAccountOpen(false);
    };

    const accountLinks = (withSettings: boolean) => (
        <>
            {withSettings && (
                <Link href="/staff/settings" className={menuItem} role="menuitem" onClick={close}>
                    <Settings className="w-4 h-4 text-primary shrink-0" aria-hidden /> Ustawienia
                </Link>
            )}
            {canUseChairMode && (
                <Link href={FOCUS_CHAIR_PATH} className={menuItem} role="menuitem" onClick={close}>
                    <Maximize className="w-4 h-4 text-chair-fg shrink-0" aria-hidden /> Tryb fotela
                </Link>
            )}
            {canOpenAdmin && (
                <Link href="/admin" className={menuItem} role="menuitem" onClick={close}>
                    <LayoutDashboard className="w-4 h-4 text-info-fg shrink-0" aria-hidden /> Zarządzanie salonem
                </Link>
            )}
            <Link href="/profile" className={menuItem} role="menuitem" onClick={close}>
                <UserRound className="w-4 h-4 text-primary shrink-0" aria-hidden /> Mój profil klienta
            </Link>
            <Link href="/" className={`${menuItem} text-danger-fg`} role="menuitem" onClick={close}>
                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden /> Opuść panel
            </Link>
            <button type="button" onClick={logout} className={`${menuItem} w-full text-left hover:text-danger-fg`} role="menuitem">
                <LogOut className="w-4 h-4 shrink-0" aria-hidden /> Wyloguj
            </button>
        </>
    );

    const navLink = (item: StaffNavItem) => {
        const active = isStaffNavActive(pathname, item.href);
        const Icon = item.icon;
        const unread = item.badge === "unread" ? unreadCount : 0;
        return (
            <li key={item.id}>
                <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`hidden xl:flex items-center gap-3.5 min-h-11 px-4 rounded-xl text-sm transition-colors ${FOCUS_RING} ${
                        active ? "bg-primary text-on-primary font-bold shadow-md shadow-primary/20" : "text-on-surface-variant font-semibold hover:bg-surface-container hover:text-on-surface"
                    }`}
                >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-on-primary" : "text-primary"}`} aria-hidden />
                    <span className="truncate flex-1">{item.label}</span>
                    {!active && <UnreadCount count={unread} />}
                </Link>
                <Link
                    href={item.href}
                    aria-label={unread > 0 ? `${item.label}, ${unread} nieprzeczytanych` : item.label}
                    title={item.label}
                    aria-current={active ? "page" : undefined}
                    className={`xl:hidden relative w-11 h-11 pointer-coarse:w-14 pointer-coarse:h-14 mx-auto flex items-center justify-center rounded-xl transition-colors ${FOCUS_RING} ${
                        active ? "bg-primary text-on-primary shadow-md shadow-primary/20" : "text-primary hover:bg-surface-container"
                    }`}
                >
                    <Icon className="w-5 h-5" aria-hidden />
                    {unread > 0 && (
                        <span className="absolute -top-1 -right-1" aria-hidden>
                            <UnreadCount count={unread} compact />
                        </span>
                    )}
                </Link>
            </li>
        );
    };

    return (
        <div className="min-h-dvh bg-background text-on-surface flex w-full">
            <aside
                aria-label="Nawigacja stanowiska"
                className="hidden md:flex flex-col shrink-0 w-16 pointer-coarse:w-20 xl:w-64 xl:pointer-coarse:w-64 sticky top-0 h-dvh z-40 border-r border-surface-container-high bg-surface-container-lowest"
            >
                <div className="h-16 flex items-center px-3 xl:px-4 border-b border-surface-container-high/60 shrink-0">
                    <Link href="/staff/my-chair" aria-label="Fresh Cut – stanowisko" className={`hidden xl:flex items-center min-h-11 min-w-0 rounded-xl px-1 ${FOCUS_RING}`}>
                        <BrandMark caption={caption} />
                    </Link>
                    <Link href="/staff/my-chair" aria-label="Fresh Cut – stanowisko" className={`xl:hidden w-11 h-11 mx-auto rounded-xl flex items-center justify-center text-primary hover:bg-surface-container-high ${FOCUS_RING}`}>
                        <BrandMarkIcon className="w-6 h-6" />
                    </Link>
                </div>

                <nav aria-label="Stanowisko" className="flex-1 overflow-y-auto custom-scrollbar py-4 px-2 xl:px-4">
                    <ul className="flex flex-col gap-1.5">{nav.map(navLink)}</ul>
                </nav>

                <div className="p-2 xl:p-4 border-t border-surface-container-high/60 shrink-0 flex flex-col gap-2">
                    {canUseChairMode && (
                        <>
                            <Link href={FOCUS_CHAIR_PATH} className={`hidden xl:flex ${PANEL_SIDE_BTN} ${PANEL_TONE.chair}`}>
                                <Maximize className="w-4 h-4 shrink-0" aria-hidden /> Tryb fotela
                            </Link>
                            <Link href={FOCUS_CHAIR_PATH} aria-label="Tryb fotela" title="Tryb fotela" className={`xl:hidden ${PANEL_SIDE_ICON} ${PANEL_TONE.chair}`}>
                                <Maximize className="w-5 h-5" aria-hidden />
                            </Link>
                        </>
                    )}
                    {canOpenAdmin && (
                        <>
                            <Link href="/admin" className={`hidden xl:flex ${PANEL_SIDE_BTN} ${PANEL_TONE.admin}`}>
                                <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden /> Zarządzanie salonem
                            </Link>
                            <Link href="/admin" aria-label="Zarządzanie salonem" title="Zarządzanie salonem" className={`xl:hidden ${PANEL_SIDE_ICON} ${PANEL_TONE.admin}`}>
                                <LayoutDashboard className="w-5 h-5" aria-hidden />
                            </Link>
                        </>
                    )}
                    <div className="h-px bg-surface-container-high/60 my-1" role="separator" />
                    <div className="relative" ref={menuRef}>
                        <button
                            type="button"
                            onClick={() => setMenuOpen((v) => !v)}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            aria-label={`Konto: ${user.fullName}`}
                            className={`w-full flex items-center justify-center xl:justify-start gap-2.5 min-h-11 pointer-coarse:min-h-14 xl:p-2 rounded-xl hover:bg-surface-container cursor-pointer ${FOCUS_RING}`}
                        >
                            <Avatar seed={user.id} src={user.avatarUrl} name={user.fullName} size="md" shape="rounded" />
                            <span className="hidden xl:flex min-w-0 flex-col items-start gap-1">
                                <span className="text-sm font-bold truncate max-w-full">{user.fullName}</span>
                                <StatusBadge tone="neutral" hideDot>
                                    {user.roleLabel}
                                </StatusBadge>
                            </span>
                            <ChevronsUpDown className="hidden xl:block w-4 h-4 ml-auto shrink-0 text-on-surface-variant" aria-hidden />
                        </button>
                        {menuOpen && (
                            <div role="menu" className="absolute left-full xl:left-0 bottom-0 xl:bottom-full ml-2 xl:ml-0 xl:mb-2 w-64 p-2 rounded-2xl border border-outline-variant/30 bg-surface-container shadow-xl z-50">
                                <div className="px-3 py-2 border-b border-outline-variant/30 mb-1">
                                    <p className="text-sm font-bold truncate">{user.fullName}</p>
                                    <p className="text-xs text-on-surface-variant">{user.roleLabel}</p>
                                </div>
                                {accountLinks(false)}
                            </div>
                        )}
                    </div>
                    <Link href="/" className={`hidden xl:flex ${PANEL_SIDE_BTN} ${PANEL_TONE.exit}`}>
                        <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden /> Opuść panel
                    </Link>
                    <Link href="/" aria-label="Opuść panel" title="Opuść panel" className={`xl:hidden ${PANEL_SIDE_ICON} ${PANEL_TONE.exit}`}>
                        <ArrowLeft className="w-5 h-5" aria-hidden />
                    </Link>
                </div>
            </aside>

            <div className="flex-1 min-w-0 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">{children}</div>

            <nav
                aria-label="Stanowisko"
                className="md:hidden fixed bottom-0 inset-x-0 z-40 grid grid-flow-col auto-cols-fr bg-surface-container-lowest/95 backdrop-blur-md border-t border-surface-container-high/60 pb-[env(safe-area-inset-bottom)]"
            >
                {nav
                    .filter((i) => i.mobile)
                    .map((item) => {
                        const active = isStaffNavActive(pathname, item.href);
                        const Icon = item.icon;
                        const unread = item.badge === "unread" ? unreadCount : 0;
                        return (
                            <Link
                                key={item.id}
                                href={item.href}
                                aria-current={active ? "page" : undefined}
                                aria-label={unread > 0 ? `${item.label}, ${unread} nieprzeczytanych` : item.label}
                                className={`relative min-h-16 min-w-0 flex flex-col items-center justify-center gap-1 text-xs font-semibold ${FOCUS_RING} ${active ? "text-primary" : "text-on-surface-variant"}`}
                            >
                                <span className={`inline-flex items-center justify-center w-12 h-7 rounded-full ${active ? "bg-primary/15" : ""}`}>
                                    <Icon className="w-5 h-5" aria-hidden />
                                </span>
                                <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
                                {unread > 0 && (
                                    <span className="absolute top-1.5 right-[calc(50%-1.75rem)]" aria-hidden>
                                        <UnreadCount count={unread} compact />
                                    </span>
                                )}
                            </Link>
                        );
                    })}
                <button
                    type="button"
                    onClick={() => setAccountOpen(true)}
                    aria-label={`Konto: ${user.fullName}`}
                    className={`min-h-16 min-w-0 flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer ${FOCUS_RING} ${isStaffNavActive(pathname, "/staff/settings") ? "text-primary" : "text-on-surface-variant"}`}
                >
                    <span className="inline-flex items-center justify-center w-12 h-7">
                        <Avatar seed={user.id} src={user.avatarUrl} name={user.fullName} size="xs" />
                    </span>
                    Konto
                </button>
            </nav>

            <Sheet isOpen={accountOpen} onClose={() => setAccountOpen(false)} side="bottom" title={user.fullName} subtitle={user.roleLabel} className="md:hidden">
                <div role="menu" className="flex flex-col gap-1 pb-[env(safe-area-inset-bottom)]">
                    {accountLinks(true)}
                </div>
            </Sheet>
        </div>
    );
}

const menuItem = `flex items-center gap-3 min-h-11 pointer-coarse:min-h-14 px-3 rounded-xl text-sm font-semibold text-on-surface hover:bg-surface-container-high transition-colors ${FOCUS_RING}`;
