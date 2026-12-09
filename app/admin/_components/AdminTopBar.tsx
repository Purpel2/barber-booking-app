"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight, LogOut, Search, UserRound } from "lucide-react";
import { ShortcutKeys, useIsMacPlatform } from "@/app/admin/_kit/ui/Kbd";
import { Avatar } from "@/lib/ui/Avatar";
import { BrandMarkIcon } from "@/lib/ui/BrandMark";
import { NAV_GROUPS, resolveNavMatch } from "@/lib/admin/nav";
import { roleLabel } from "@/lib/admin/role-labels";
import { logoutUser } from "@/app/actions/auth";

interface AdminTopBarProps {
    user: {
        id?: string;
        fullName: string;
        email: string | null;
        avatarUrl?: string | null;
        role: string;
    };
}

const itemClass =
    "w-full min-h-11 px-3 flex items-center gap-3 rounded-xl text-sm text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

/**
 * Górny pasek panelu: okruszki „grupa › widok”, paleta poleceń (Ctrl+K) i menu konta z linkiem do strony salonu
 * (na ekranach < lg jedyne wejście na stronę obok arkusza „Więcej”).
 */
export default function AdminTopBar({ user }: AdminTopBarProps) {
    const pathname = usePathname();
    const isMac = useIsMacPlatform();
    const router = useRouter();
    const current = resolveNavMatch(pathname);
    const groupLabel = current ? NAV_GROUPS.find((g) => g.id === current.group)?.label : undefined;
    const isRoot = !current || current.href === "/admin";

    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const menuId = useId();

    useEffect(() => {
        if (!menuOpen) return;
        const onPointerDown = (e: PointerEvent) => {
            if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setMenuOpen(false);
                buttonRef.current?.focus();
            }
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [menuOpen]);

    const openPalette = () => window.dispatchEvent(new CustomEvent("open-command-palette"));

    const logout = async () => {
        setMenuOpen(false);
        await logoutUser();
        router.push("/login");
    };

    return (
        <header className="sticky top-0 w-full z-40 print:hidden bg-surface-container-lowest/80 backdrop-blur-md border-b border-surface-container-high/60">
            <div className="h-16 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-10 3xl:px-14 4xl:px-16 max-w-680 mx-auto">
                <div className="flex items-center gap-2 min-w-0">
                    <Link
                        href="/admin"
                        aria-label="Fresh Cut – pulpit panelu"
                        className="lg:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-primary hover:bg-surface-container-high transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <BrandMarkIcon className="w-6 h-6" />
                    </Link>
                    <nav aria-label="Ścieżka nawigacyjna" className="flex items-center gap-1.5 min-w-0 text-sm">
                        {isRoot ? (
                            <span className="font-headline font-bold text-on-surface truncate">Pulpit</span>
                        ) : (
                            <>
                                {groupLabel && (
                                    <>
                                        <span className="hidden sm:inline text-on-surface-variant truncate">{groupLabel}</span>
                                        <ChevronRight className="hidden sm:inline w-4 h-4 text-on-surface-variant/50 shrink-0" aria-hidden="true" />
                                    </>
                                )}
                                <span className="font-headline font-bold text-on-surface truncate" aria-current="page">
                                    {current?.label}
                                </span>
                            </>
                        )}
                    </nav>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={openPalette}
                        className="min-h-11 hidden sm:inline-flex items-center gap-3 px-3.5 rounded-xl bg-surface-input border border-surface-container-high hover:border-primary/40 text-on-surface-variant hover:text-on-surface text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label={`Szukaj w panelu (${isMac ? "⌘" : "Ctrl"}+K)`}
                    >
                        <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="pr-2 md:pr-6">Szukaj w panelu…</span>
                        <ShortcutKeys keys={["mod", "K"]} className="hidden md:inline-flex" />
                    </button>
                    <button
                        type="button"
                        onClick={openPalette}
                        className="sm:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label="Wyszukaj moduł lub akcję"
                    >
                        <Search className="w-5 h-5" aria-hidden="true" />
                    </button>

                    <div className="relative" ref={menuRef}>
                        <button
                            ref={buttonRef}
                            type="button"
                            onClick={() => setMenuOpen((v) => !v)}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            aria-controls={menuId}
                            className="min-h-11 inline-flex items-center gap-2 pl-1 pr-2 rounded-xl hover:bg-surface-container-high transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Avatar seed={user.id} src={user.avatarUrl} name={user.fullName} size="sm" />
                            <span className="hidden md:flex flex-col text-left leading-tight">
                                <span className="text-sm font-semibold text-on-surface truncate max-w-40">{user.fullName}</span>
                                <span className="text-xs text-on-surface-variant">{roleLabel(user.role)}</span>
                            </span>
                            <ChevronDown className={`w-4 h-4 text-on-surface-variant transition-transform ${menuOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                            <span className="sr-only">Menu konta</span>
                        </button>

                        {menuOpen && (
                            <div
                                id={menuId}
                                role="menu"
                                aria-label="Konto"
                                className="absolute right-0 mt-2 w-64 rounded-2xl bg-surface-container-low border border-outline-variant/30 shadow-2xl p-2"
                            >
                                <div className="px-3 py-2 md:hidden">
                                    <p className="text-sm font-semibold text-on-surface truncate">{user.fullName}</p>
                                    <p className="text-xs text-on-surface-variant">{roleLabel(user.role)}</p>
                                </div>
                                <Link href="/" role="menuitem" onClick={() => setMenuOpen(false)} className={`${itemClass} text-danger-fg`}>
                                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    Opuść panel
                                </Link>
                                <Link href="/profile" role="menuitem" onClick={() => setMenuOpen(false)} className={itemClass}>
                                    <UserRound className="w-4 h-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                                    Mój profil klienta
                                </Link>
                                <div className="my-1 h-px bg-surface-container-high" role="separator" />
                                <button type="button" role="menuitem" onClick={logout} className={`${itemClass} text-danger-fg hover:bg-danger-bg`}>
                                    <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    Wyloguj
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </header>
    );
}
