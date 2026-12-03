"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface LiveRefreshState {
    lastSyncedAt: string;
    isSyncing: boolean;
    isStale: boolean;
    refresh: () => Promise<void>;
}

interface Options<T> {
    key: string;
    load: () => Promise<T | null>;
    onData: (data: T) => void;
    initialSyncedAt: string;
    intervalMs?: number;
    enabled?: boolean;
}

/**
 * Odświeżanie „na żywo”: co `intervalMs` gdy karta jest widoczna, natychmiast po powrocie
 * do karty / wybudzeniu tabletu i po zmianie klucza. Numer sekwencji odrzuca odpowiedzi spóźnione
 * (przy szybkim przełączaniu dni widoczny jest zawsze wybrany dzień).
 */
export function useLiveRefresh<T>({ key, load, onData, initialSyncedAt, intervalMs = 30_000, enabled = true }: Options<T>): LiveRefreshState {
    const [lastSyncedAt, setLastSyncedAt] = useState(initialSyncedAt);
    const [isSyncing, setIsSyncing] = useState(false);
    const [failed, setFailed] = useState(false);
    const [offline, setOffline] = useState(false);

    const seqRef = useRef(0);
    const loadRef = useRef(load);
    const onDataRef = useRef(onData);
    const lastRunRef = useRef(0);
    const firstKeyRef = useRef(true);

    useEffect(() => {
        loadRef.current = load;
        onDataRef.current = onData;
    });

    const run = useCallback(async () => {
        const seq = ++seqRef.current;
        lastRunRef.current = Date.now();
        setIsSyncing(true);
        try {
            const data = await loadRef.current();
            if (seq !== seqRef.current) return;
            if (data) {
                onDataRef.current(data);
                setLastSyncedAt(new Date().toISOString());
                setFailed(false);
            } else {
                setFailed(true);
            }
        } catch {
            if (seq === seqRef.current) setFailed(true);
        } finally {
            if (seq === seqRef.current) setIsSyncing(false);
        }
    }, []);

    useEffect(() => {
        if (firstKeyRef.current) {
            firstKeyRef.current = false;
            return;
        }
        if (enabled) void run();
    }, [key, enabled, run]);

    useEffect(() => {
        if (!enabled) return;
        const id = window.setInterval(() => {
            if (document.visibilityState === "visible" && navigator.onLine !== false) void run();
        }, intervalMs);
        return () => window.clearInterval(id);
    }, [enabled, intervalMs, run]);

    useEffect(() => {
        if (!enabled) return;
        const onVisible = () => {
            if (document.visibilityState === "visible" && Date.now() - lastRunRef.current > 5_000) void run();
        };
        const onOnline = () => {
            setOffline(false);
            void run();
        };
        const onOffline = () => setOffline(true);
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", onOffline);
        return () => {
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("online", onOnline);
            window.removeEventListener("offline", onOffline);
        };
    }, [enabled, run]);

    return { lastSyncedAt, isSyncing, isStale: failed || offline, refresh: run };
}
