"use client";

import { useState, useSyncExternalStore } from "react";
import { getMinutesFromDate } from "@/lib/time-utils";

/**
 * Bieżąca minuta dnia w Europe/Warsaw, odświeżana co minutę (linia "teraz" w siatkach).
 * `serverTime` (ISO / ms z serwera, np. `fetchedAt`): render serwerowy i hydracja używają tej samej chwili,
 * więc tekst „Teraz HH:MM” nie rozjeżdża się na granicy minuty (błąd hydracji); zaraz po hydracji
 * hook przechodzi na zegar klienta.
 */
export function useNowMinute(serverTime?: string | number): number {
    const [fallback] = useState(() => Date.now());
    const ts = useSyncExternalStore(
        subscribeNow,
        () => nowSnapshot,
        () => (serverTime !== undefined ? new Date(serverTime).getTime() : fallback)
    );
    return getMinutesFromDate(new Date(ts));
}

/** Bieżąca chwila (ms) z tego samego zegara minutowego – np. „nierozliczona” na kaflu wizyty. */
export function useNowMs(serverTime?: string | number): number {
    const [fallback] = useState(() => Date.now());
    return useSyncExternalStore(
        subscribeNow,
        () => nowSnapshot,
        () => (serverTime !== undefined ? new Date(serverTime).getTime() : fallback)
    );
}

let nowSnapshot = Date.now();
const nowListeners = new Set<() => void>();
let nowTimer: number | null = null;

function subscribeNow(listener: () => void): () => void {
    nowListeners.add(listener);
    if (nowTimer === null) {
        nowSnapshot = Date.now();
        nowTimer = window.setInterval(() => {
            nowSnapshot = Date.now();
            nowListeners.forEach((l) => l());
        }, 60_000);
    }
    return () => {
        nowListeners.delete(listener);
        if (nowListeners.size === 0 && nowTimer !== null) {
            window.clearInterval(nowTimer);
            nowTimer = null;
        }
    };
}

/** Bieżący timestamp (ms) odświeżany co minutę; na serwerze 0 (akcje zależne od czasu pojawiają się po hydracji). */
export function useNowTimestamp(): number {
    return useSyncExternalStore(subscribeNow, () => nowSnapshot, () => 0);
}
