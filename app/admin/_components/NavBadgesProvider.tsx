"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { NAV_BADGES_REFRESH_EVENT, type NavBadges } from "@/lib/admin/nav-badges";
import { getNavBadgesAction } from "@/app/admin/_actions/nav-badges-actions";

const NavBadgesContext = createContext<NavBadges>({});

const POLL_INTERVAL_MS = 60_000;

/**
 * Jedno źródło liczników dla Sidebara i BottomNav (bez podwójnego odpytywania).
 * Odświeża: co 60 s (tylko gdy karta jest widoczna), po zmianie trasy, po powrocie do karty
 * oraz natychmiast po zdarzeniu `requestNavBadgesRefresh()` wysyłanym z mutacji.
 */
export function NavBadgesProvider({ children }: { children: ReactNode }) {
    const [badges, setBadges] = useState<NavBadges>({});
    const pathname = usePathname();
    const inFlight = useRef(false);

    const refresh = useCallback(async () => {
        if (inFlight.current) return;
        inFlight.current = true;
        try {
            setBadges(await getNavBadgesAction());
        } catch {
        } finally {
            inFlight.current = false;
        }
    }, []);

    useEffect(() => {
        void refresh();
    }, [pathname, refresh]);

    useEffect(() => {
        const interval = window.setInterval(() => {
            if (document.visibilityState === "visible") void refresh();
        }, POLL_INTERVAL_MS);
        const onVisible = () => {
            if (document.visibilityState === "visible") void refresh();
        };
        const onRequest = () => void refresh();

        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener(NAV_BADGES_REFRESH_EVENT, onRequest);
        return () => {
            window.clearInterval(interval);
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener(NAV_BADGES_REFRESH_EVENT, onRequest);
        };
    }, [refresh]);

    return <NavBadgesContext.Provider value={badges}>{children}</NavBadgesContext.Provider>;
}

/** Liczniki przy pozycjach nawigacji panelu z kontekstu NavBadgesProvider. */
export function useNavBadges(): NavBadges {
    return useContext(NavBadgesContext);
}
