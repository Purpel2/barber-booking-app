"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronsLeft, LogOut, Maximize } from "lucide-react";
import { PANEL_SIDE_BTN, PANEL_SIDE_ICON, PANEL_TONE } from "@/lib/ui/buttons";
import { FOCUS_CHAIR_PATH } from "@/lib/staff/nav";
import { BrandMark, BrandMarkIcon } from "@/lib/ui/BrandMark";
import { roleLabel } from "@/lib/admin/role-labels";
import { Avatar } from "@/lib/ui/Avatar";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { logoutUser } from "@/app/actions/auth";
import {
    NAV_GROUPS,
    getGroupedNavItems,
    isNavItemActive,
    navViewerToUser,
    resolveActiveGroup,
    type NavGroup,
    type NavItem,
    type NavViewer,
} from "@/lib/admin/nav";
import { formatBadgeCount, summarizeGroupBadges } from "@/lib/admin/nav-badges";
import { useNavBadges } from "./NavBadgesProvider";
import { useNavGroupState } from "./useNavGroupState";
import { NavBadge } from "./NavBadge";

interface AdminSidebarProps {
    user: {
        id?: string;
        fullName: string;
        email: string | null;
        avatarUrl?: string | null;
        role: string;
    };
    viewer: NavViewer;
    initialCollapsed?: boolean;
}

interface RailTooltip {
    label: string;
    hint?: string;
    top: number;
    path: string;
}

const RAIL_COOKIE = "admin_sidebar_collapsed";

/**
 * Pasek boczny panelu:
 * - `lg` (1024–1279 px): tryb ikon 64 px z podpowiedziami i separatorami grup,
 * - `xl` (≥1280 px): pełny pasek z grupami-akordeonami (DZIŚ zawsze rozwinięte),
 * - liczniki "na żywo" z NavBadgesProvider; zwinięta grupa pokazuje sumę liczników.
 */
export default function AdminSidebar({ user, viewer, initialCollapsed = false }: AdminSidebarProps) {
    const pathname = usePathname();
    const router = useRouter();
    const badges = useNavBadges();
    const { expanded, toggle } = useNavGroupState();
    const [pinnedRail, setPinnedRail] = useState(initialCollapsed);
    const [tooltip, setTooltip] = useState<RailTooltip | null>(null);

    const grouped = useMemo(
        () => getGroupedNavItems({ user: navViewerToUser(viewer), isBarber: viewer.isBarber }),
        [viewer]
    );
    const allItems = useMemo(() => Object.values(grouped).flat(), [grouped]);
    const activeGroup = resolveActiveGroup(pathname, allItems);
    const visibleGroups = NAV_GROUPS.filter((g) => grouped[g.id].length > 0);

    const fullOnly = pinnedRail ? "hidden" : "hidden xl:block";
    const fullOnlyFlex = pinnedRail ? "hidden" : "hidden xl:flex";
    const railOnly = pinnedRail ? "block" : "block xl:hidden";
    const railOnlyFlex = pinnedRail ? "flex" : "flex xl:hidden";

    const togglePinnedRail = () => {
        setTooltip(null);
        const next = !pinnedRail;
        setPinnedRail(next);
        document.cookie = `${RAIL_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
    };

    const handleLogout = async () => {
        await logoutUser();
        router.push("/login");
    };

    const isGroupExpanded = (group: NavGroup, collapsible: boolean) =>
        !collapsible || group === activeGroup || expanded.includes(group);

    const showPlainTooltip = (label: string, el: HTMLElement) => {
        const rect = el.getBoundingClientRect();
        setTooltip({ label, top: rect.top + rect.height / 2, path: pathname });
    };

    const showTooltip = (item: NavItem, el: HTMLElement) => {
        const rect = el.getBoundingClientRect();
        const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
        const hint =
            badge?.kind === "count"
                ? `${formatBadgeCount(badge.value)} do obsłużenia`
                : badge?.kind === "text"
                    ? `Następny klient za ${badge.value}`
                    : badge?.kind === "dot"
                        ? badge.title
                        : undefined;
        setTooltip({ label: item.label, hint, top: rect.top + rect.height / 2, path: pathname });
    };

    return (
        <aside
            className={`hidden lg:flex print:hidden flex-col shrink-0 border-r border-surface-container-high bg-surface-container-lowest transition-[width] duration-200 z-30 sticky top-0 h-dvh ${pinnedRail ? "w-16" : "w-16 xl:w-68"
                }`}
            aria-label="Nawigacja panelu"
            onMouseLeave={() => setTooltip(null)}
        >
            <div className="h-16 flex items-center justify-between gap-2 px-3 xl:px-4 border-b border-surface-container-high/60 shrink-0">
                <Link
                    href="/admin"
                    aria-label="Fresh Cut – pulpit panelu"
                    className={`${fullOnlyFlex} items-center min-h-11 min-w-0 rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
                >
                    <BrandMark caption="Zarządzanie salonem" />
                </Link>
                <Link
                    href="/admin"
                    aria-label="Fresh Cut – przejdź do pulpitu"
                    className={`${railOnlyFlex} w-11 h-11 mx-auto rounded-xl items-center justify-center text-primary hover:bg-surface-container-high transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
                >
                    <BrandMarkIcon className="w-6 h-6" />
                </Link>
                <button
                    type="button"
                    onClick={togglePinnedRail}
                    className={`${pinnedRail ? "hidden" : "hidden xl:inline-flex"} shrink-0 min-w-11 min-h-11 items-center justify-center rounded-xl text-on-surface-variant/70 hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
                    aria-label="Zwiń menu"
                    aria-expanded={true}
                    aria-controls="admin-nav"
                >
                    <ChevronsLeft className="w-4 h-4" aria-hidden="true" />
                </button>
            </div>

            {pinnedRail && (
                <div className="hidden xl:flex justify-center py-1 border-b border-surface-container-high/40 shrink-0">
                    <button
                        type="button"
                        onClick={togglePinnedRail}
                        onMouseEnter={(e) => showPlainTooltip("Rozwiń menu", e.currentTarget)}
                        onMouseLeave={() => setTooltip(null)}
                        onFocus={(e) => showPlainTooltip("Rozwiń menu", e.currentTarget)}
                        onBlur={() => setTooltip(null)}
                        className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant/70 hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label="Rozwiń menu"
                        aria-expanded={false}
                        aria-controls="admin-nav"
                    >
                        <ChevronsLeft className="w-4 h-4 rotate-180" aria-hidden="true" />
                    </button>
                </div>
            )}

            <nav id="admin-nav" className={`${fullOnly} custom-scrollbar flex-1 overflow-y-auto px-4 py-5`} aria-label="Moduły panelu">
                <ul className="flex flex-col gap-4">
                    {visibleGroups.map((group) => {
                        const items = grouped[group.id];
                        const isOpen = isGroupExpanded(group.id, group.collapsible);
                        const containsActive = group.id === activeGroup;
                        const summary = summarizeGroupBadges(items.map((it) => (it.badgeKey ? badges[it.badgeKey] : undefined)));
                        const listId = `nav-group-${group.id}`;

                        return (
                            <li key={group.id}>
                                {group.collapsible ? (
                                    <button
                                        type="button"
                                        onClick={() => !containsActive && toggle(group.id)}
                                        aria-expanded={isOpen}
                                        aria-controls={listId}
                                        aria-disabled={containsActive || undefined}
                                        title={containsActive ? "Grupa bieżącej strony jest zawsze rozwinięta" : undefined}
                                        className="w-full min-h-11 px-4 flex items-center justify-between gap-2 rounded-xl font-label text-xs font-bold text-on-surface-variant/70 uppercase tracking-label hover:text-on-surface transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <span>{group.label}</span>
                                        <span className="flex items-center gap-1.5">
                                            {!isOpen && summary.count > 0 && (
                                                <NavBadge badge={{ kind: "count", value: summary.count }} />
                                            )}
                                            {!isOpen && summary.count === 0 && summary.hasDot && (
                                                <NavBadge badge={{ kind: "dot", title: "Element wymaga uwagi" }} />
                                            )}
                                            <ChevronDown
                                                className={`w-3.5 h-3.5 transition-transform ${isOpen ? "" : "-rotate-90"}`}
                                                aria-hidden="true"
                                            />
                                        </span>
                                    </button>
                                ) : (
                                    <h3 className="px-4 min-h-11 flex items-center font-label text-xs font-bold text-on-surface-variant/70 uppercase tracking-label select-none">
                                        {group.label}
                                    </h3>
                                )}

                                {isOpen && (
                                    <ul id={listId} className="mt-1 flex flex-col gap-1.5">
                                        {items.map((item) => {
                                            const active = isNavItemActive(item, pathname);
                                            const Icon = item.icon;
                                            const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
                                            return (
                                                <li key={item.id}>
                                                    <Link
                                                        href={item.href}
                                                        aria-current={active ? "page" : undefined}
                                                        className={`flex items-center gap-3.5 min-h-11 px-4 rounded-xl text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container-lowest ${active
                                                                ? "bg-primary text-on-primary font-bold shadow-md shadow-primary/20"
                                                                : "text-on-surface-variant font-semibold hover:bg-surface-container hover:text-on-surface"
                                                            }`}
                                                    >
                                                        <Icon className={`w-4 h-4 shrink-0 ${active ? "text-on-primary" : "text-primary"}`} aria-hidden="true" />
                                                        <span className="truncate flex-1">{item.label}</span>
                                                        {item.devOnly && (
                                                            <StatusBadge tone="neutral" hideDot>DEV</StatusBadge>
                                                        )}
                                                        <NavBadge badge={badge} onActive={active} />
                                                    </Link>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </nav>

            <nav
                className={`${railOnly} custom-scrollbar flex-1 overflow-y-auto overflow-x-hidden py-3`}
                aria-label="Moduły panelu (ikony)"
                onScroll={() => setTooltip(null)}
            >
                {visibleGroups.map((group, gIdx) => (
                    <div key={group.id}>
                        {gIdx > 0 && <div className="w-8 h-px bg-surface-container-high mx-auto my-2" role="separator" aria-label={group.label} />}
                        <ul className="flex flex-col gap-1.5">
                            {grouped[group.id].map((item) => {
                                const active = isNavItemActive(item, pathname);
                                const Icon = item.icon;
                                const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
                                return (
                                    <li key={item.id} className="flex justify-center">
                                        <Link
                                            href={item.href}
                                            aria-label={item.label}
                                            aria-current={active ? "page" : undefined}
                                            onClick={() => setTooltip(null)}
                                            onMouseEnter={(e) => showTooltip(item, e.currentTarget)}
                                            onMouseLeave={() => setTooltip(null)}
                                            onFocus={(e) => showTooltip(item, e.currentTarget)}
                                            onBlur={() => setTooltip(null)}
                                            className={`relative w-11 h-11 flex items-center justify-center rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container-lowest ${active
                                                    ? "bg-primary text-on-primary shadow-md shadow-primary/20"
                                                    : "text-primary hover:bg-surface-container"
                                                }`}
                                        >
                                            <Icon className="w-5 h-5" aria-hidden="true" />
                                            {badge && (
                                                <span className="absolute -top-1 -right-1">
                                                    <NavBadge badge={badge} compact />
                                                </span>
                                            )}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </nav>

            {tooltip && tooltip.path === pathname && (
                <div
                    role="tooltip"
                    style={{ top: tooltip.top, left: 72 }}
                    className="fixed z-50 -translate-y-1/2 pointer-events-none px-3 py-2 rounded-xl bg-surface-container-highest border border-surface-container-high shadow-xl text-xs text-on-surface whitespace-nowrap"
                >
                    <span className="font-bold block">{tooltip.label}</span>
                    {tooltip.hint && <span className="text-on-surface-variant block">{tooltip.hint}</span>}
                </div>
            )}

            <div className="p-3 xl:px-4 xl:pb-5 border-t border-surface-container-high/60 shrink-0 flex flex-col gap-2">
                {viewer.isBarber && (
                    <>
                        <Link href={FOCUS_CHAIR_PATH} className={`${fullOnlyFlex} ${PANEL_SIDE_BTN} ${PANEL_TONE.chair}`}>
                            <Maximize className="w-4 h-4 shrink-0" aria-hidden="true" />
                            Tryb fotela
                        </Link>
                        <Link
                            href={FOCUS_CHAIR_PATH}
                            aria-label="Tryb fotela"
                            onMouseEnter={(e) => showPlainTooltip("Tryb fotela", e.currentTarget)}
                            onMouseLeave={() => setTooltip(null)}
                            onFocus={(e) => showPlainTooltip("Tryb fotela", e.currentTarget)}
                            onBlur={() => setTooltip(null)}
                            className={`${railOnlyFlex} ${PANEL_SIDE_ICON} ${PANEL_TONE.chair}`}
                        >
                            <Maximize className="w-5 h-5" aria-hidden="true" />
                        </Link>
                        <div className="h-px bg-surface-container-high/60 my-1" role="separator" />
                    </>
                )}
                <div className={`${fullOnlyFlex} items-center justify-between gap-2 bg-surface-container p-3 rounded-xl border border-surface-container-high/50`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar seed={user.id} src={user.avatarUrl} name={user.fullName} size="md" shape="rounded" />
                        <div className="min-w-0 flex flex-col items-start gap-1">
                            <span className="text-sm font-bold text-on-surface truncate block max-w-full">{user.fullName}</span>
                            <StatusBadge tone={user.role === "ADMIN" ? "primary" : "neutral"} hideDot>
                                {roleLabel(user.role)}
                            </StatusBadge>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg hover:bg-danger/10 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label="Wyloguj z panelu"
                    >
                        <LogOut className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>
                <div className={`${railOnlyFlex} flex-col items-center gap-2`}>
                    <Avatar seed={user.id} src={user.avatarUrl} name={user.fullName} size="md" shape="rounded" />
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg hover:bg-danger/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label="Wyloguj"
                    >
                        <LogOut className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>
                <Link href="/" className={`${fullOnlyFlex} ${PANEL_SIDE_BTN} ${PANEL_TONE.exit}`}>
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Opuść panel
                </Link>
                <Link
                    href="/"
                    aria-label="Opuść panel"
                    onMouseEnter={(e) => showPlainTooltip("Opuść panel", e.currentTarget)}
                    onMouseLeave={() => setTooltip(null)}
                    onFocus={(e) => showPlainTooltip("Opuść panel", e.currentTarget)}
                    onBlur={() => setTooltip(null)}
                    className={`${railOnlyFlex} ${PANEL_SIDE_ICON} ${PANEL_TONE.exit}`}
                >
                    <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                </Link>
            </div>
        </aside>
    );
}
