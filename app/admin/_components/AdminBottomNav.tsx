"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Footprints, Menu, Store } from "lucide-react";
import { Sheet } from "@/lib/ui/Sheet";
import {
    NAV_GROUPS,
    getGroupedNavItems,
    getMobilePrimaryNavItems,
    isNavItemActive,
    navViewerToUser,
    type NavViewer,
} from "@/lib/admin/nav";
import { requestNavBadgesRefresh, summarizeGroupBadges } from "@/lib/admin/nav-badges";
import { hasPermission } from "@/lib/auth/has-permission";
import { WalkInModal } from "@/app/admin/calendar/_components/WalkInModal";
import { useNavBadges } from "./NavBadgesProvider";
import { NavBadge } from "./NavBadge";

interface AdminBottomNavProps {
    viewer: NavViewer;
}

/**
 * Dolny pasek mobilny (< lg): Pulpit, Kalendarz, Walk-in (akcja), Klienci, Więcej.
 * "Więcej" otwiera arkusz ze wszystkimi grupami i licznikami. Margines bezpieczny iOS.
 */
export default function AdminBottomNav({ viewer }: AdminBottomNavProps) {
    const pathname = usePathname();
    const router = useRouter();
    const badges = useNavBadges();
    const [isSheetOpen, setIsSheetOpen] = useState(false);
    const [isWalkInOpen, setIsWalkInOpen] = useState(false);

    const viewerUser = useMemo(() => navViewerToUser(viewer), [viewer]);
    const navOptions = useMemo(() => ({ user: viewerUser, isBarber: viewer.isBarber }), [viewerUser, viewer.isBarber]);
    const primary = useMemo(() => getMobilePrimaryNavItems(navOptions), [navOptions]);
    const grouped = useMemo(() => getGroupedNavItems(navOptions), [navOptions]);
    const canWalkIn = hasPermission(viewerUser, "MANAGE_APPOINTMENTS");

    const [first, second, third] = primary;
    const isAnyOtherActive = !primary.some((it) => isNavItemActive(it, pathname));

    const hiddenSummary = summarizeGroupBadges(
        Object.values(grouped)
            .flat()
            .filter((it) => !primary.includes(it))
            .map((it) => (it.badgeKey ? badges[it.badgeKey] : undefined))
    );

    const tabClass = (active: boolean) =>
        `relative flex flex-col items-center justify-center min-h-[52px] px-1 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? "text-primary font-bold" : "text-on-surface-variant hover:text-on-surface"
        }`;

    const renderTab = (item: (typeof primary)[number] | undefined) => {
        if (!item) return <span />;
        const active = isNavItemActive(item, pathname);
        const Icon = item.icon;
        const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
        return (
            <Link href={item.href} className={tabClass(active)} aria-current={active ? "page" : undefined}>
                <span className={`relative p-1 rounded-lg ${active ? "bg-primary/15" : ""}`}>
                    <Icon className="w-5 h-5" />
                    {badge && (
                        <span className="absolute -top-1.5 -right-2.5">
                            <NavBadge badge={badge} compact />
                        </span>
                    )}
                </span>
                <span className="text-xs tracking-tight mt-0.5 truncate max-w-18">
                    {item.id === "nav-users" ? "Klienci" : item.label}
                </span>
            </Link>
        );
    };

    return (
        <>
            <nav
                className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-surface-container/95 backdrop-blur-md border-t border-surface-container-high/80 px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl select-none"
                aria-label="Nawigacja mobilna"
            >
                <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
                    {renderTab(first)}
                    {renderTab(second)}

                    {canWalkIn ? (
                        <button
                            type="button"
                            onClick={() => setIsWalkInOpen(true)}
                            className="flex flex-col items-center justify-center min-h-13 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl"
                            aria-label="Walk-in: przypisz klienta do najbliższego wolnego barbera"
                        >
                            <span className="w-11 h-11 -mt-4 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-lg shadow-primary/30 border-4 border-surface-container">
                                <Footprints className="w-5 h-5" aria-hidden="true" />
                            </span>
                            <span className="text-xs tracking-tight text-primary font-bold">Walk-in</span>
                        </button>
                    ) : (
                        <span />
                    )}

                    {renderTab(third)}

                    <button
                        type="button"
                        onClick={() => setIsSheetOpen(true)}
                        className={`${tabClass(isAnyOtherActive || isSheetOpen)} cursor-pointer`}
                        aria-label="Pokaż wszystkie moduły"
                        aria-expanded={isSheetOpen}
                    >
                        <span className={`relative p-1 rounded-lg ${isAnyOtherActive || isSheetOpen ? "bg-primary/15" : ""}`}>
                            <Menu className="w-5 h-5" aria-hidden="true" />
                            {(hiddenSummary.count > 0 || hiddenSummary.hasDot) && (
                                <span className="absolute -top-1.5 -right-2.5">
                                    <NavBadge
                                        compact
                                        badge={
                                            hiddenSummary.count > 0
                                                ? { kind: "count", value: hiddenSummary.count }
                                                : { kind: "dot", title: "Element wymaga uwagi" }
                                        }
                                    />
                                </span>
                            )}
                        </span>
                        <span className="text-xs tracking-tight mt-0.5">Więcej</span>
                    </button>
                </div>
            </nav>

            <Sheet
                isOpen={isSheetOpen}
                onClose={() => setIsSheetOpen(false)}
                side="bottom"
                title="Wszystkie moduły"
                className="lg:hidden max-h-[85dvh]"
                bodyClassName="custom-scrollbar space-y-5 pb-[max(2rem,env(safe-area-inset-bottom))]"
            >
                <Link
                    href="/"
                    onClick={() => setIsSheetOpen(false)}
                    className="flex items-center gap-3 min-h-12 px-4 rounded-2xl border border-primary/30 hover:border-primary/60 bg-primary/10 hover:bg-primary/20 text-primary font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <Store className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                        <span className="block font-headline font-bold text-sm">Strona salonu</span>
                        <span className="block text-xs text-on-surface-variant">Rezerwacje, cennik i Klub VIP</span>
                    </span>
                </Link>

                {NAV_GROUPS.filter((g) => grouped[g.id].length > 0).map((group) => (
                    <section key={group.id} aria-labelledby={`sheet-group-${group.id}`} className="space-y-2">
                        <h4
                            id={`sheet-group-${group.id}`}
                            className="font-label text-xs font-bold text-on-surface-variant uppercase tracking-[0.18em] px-1"
                        >
                            {group.label}
                        </h4>
                        <div className="grid grid-cols-2 gap-2">
                            {grouped[group.id].map((item) => {
                                const active = isNavItemActive(item, pathname);
                                const Icon = item.icon;
                                const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
                                return (
                                    <Link
                                        key={item.id}
                                        href={item.href}
                                        onClick={() => setIsSheetOpen(false)}
                                        aria-current={active ? "page" : undefined}
                                        className={`flex items-center gap-2.5 min-h-12 px-3 rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active
                                                ? "bg-primary/15 text-primary border-primary/40 font-bold"
                                                : "bg-surface-container-high/40 text-on-surface hover:bg-surface-container-high border-surface-container-high/60"
                                            }`}
                                    >
                                        <Icon className="w-4 h-4 shrink-0 text-primary" />
                                        <span className="text-xs truncate flex-1">{item.label}</span>
                                        <NavBadge badge={badge} />
                                    </Link>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </Sheet>

            {isWalkInOpen && (
                <WalkInModal
                    isOpen
                    onClose={() => setIsWalkInOpen(false)}
                    onSuccess={() => {
                        requestNavBadgesRefresh();
                        if (pathname.startsWith("/admin/calendar")) router.refresh();
                        else router.push("/admin/calendar");
                    }}
                />
            )}
        </>
    );
}
