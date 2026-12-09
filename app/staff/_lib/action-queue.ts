"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type QueuedChairAction =
    | { kind: "status"; reservationId: string; status: "IN_PROGRESS" | "CONFIRMED"; at: string }
    | { kind: "note"; reservationId: string; note: string; at: string };

export type QueueExecResult = { ok: true } | { ok: false; error: string };

interface StoredAction {
    id: string;
    action: QueuedChairAction;
    attempts: number;
}

const STORAGE_KEY = "freshcut.chair.action-queue.v1";
const MAX_AGE_MS = 6 * 3_600_000;
const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 60_000;

/** Błąd sieci (brak połączenia / zerwane żądanie) – w odróżnieniu od odpowiedzi serwera. */
export function isNetworkError(err: unknown): boolean {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
    if (err instanceof TypeError) return true;
    const msg = err instanceof Error ? err.message : String(err);
    return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg);
}

/** Opóźnienie kolejnej próby wysłania akcji z kolejki (rośnie wykładniczo, z górnym limitem). */
export function backoffDelay(attempts: number): number {
    return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));
}

/** Scalanie: nowa akcja zastępuje wcześniejszą tego samego rodzaju dla tej samej wizyty. */
export function mergeQueue(queue: StoredAction[], next: StoredAction): StoredAction[] {
    return [...queue.filter((q) => !(q.action.kind === next.action.kind && q.action.reservationId === next.action.reservationId)), next];
}

function readStorage(): StoredAction[] {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw) as StoredAction[];
        const cutoff = Date.now() - MAX_AGE_MS;
        return Array.isArray(parsed) ? parsed.filter((q) => q?.action && new Date(q.action.at).getTime() >= cutoff) : [];
    } catch {
        return [];
    }
}

function writeStorage(queue: StoredAction[]) {
    try {
        if (queue.length === 0) window.localStorage.removeItem(STORAGE_KEY);
        else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
    } catch {
    }
}

export interface ChairActionQueue {
    pendingCount: number;
    pendingStatus: Record<string, "IN_PROGRESS" | "CONFIRMED">;
    run: (action: QueuedChairAction) => Promise<{ state: "done" } | { state: "queued" } | { state: "rejected"; error: string }>;
    flush: () => Promise<void>;
}

/**
 * Kolejka akcji stanowiska barbera działająca bez sieci: zapisuje akcje lokalnie i wysyła je po odzyskaniu połączenia.
 * Ponawia nieudane próby z rosnącym opóźnieniem; odrzucone przez serwer zgłasza przez `onRejected`.
 */
export function useChairActionQueue(options: {
    execute: (action: QueuedChairAction) => Promise<QueueExecResult>;
    onFlushed?: (applied: number) => void;
    onRejected?: (action: QueuedChairAction, error: string) => void;
}): ChairActionQueue {
    const [queue, setQueue] = useState<StoredAction[]>([]);
    const queueRef = useRef<StoredAction[]>([]);
    const optsRef = useRef(options);
    const flushingRef = useRef(false);
    const timerRef = useRef<number | null>(null);

    useEffect(() => {
        optsRef.current = options;
    });

    const commit = useCallback((next: StoredAction[]) => {
        queueRef.current = next;
        setQueue(next);
        writeStorage(next);
    }, []);

    const flush = useCallback(async () => {
        if (flushingRef.current || queueRef.current.length === 0) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        flushingRef.current = true;
        let applied = 0;
        try {
            for (const item of [...queueRef.current]) {
                try {
                    const res = await optsRef.current.execute(item.action);
                    commit(queueRef.current.filter((q) => q.id !== item.id));
                    if (res.ok) applied++;
                    else optsRef.current.onRejected?.(item.action, res.error);
                } catch (err) {
                    if (!isNetworkError(err)) {
                        commit(queueRef.current.filter((q) => q.id !== item.id));
                        optsRef.current.onRejected?.(item.action, err instanceof Error ? err.message : "Błąd serwera");
                        continue;
                    }
                    commit(queueRef.current.map((q) => (q.id === item.id ? { ...q, attempts: q.attempts + 1 } : q)));
                    break;
                }
            }
        } finally {
            flushingRef.current = false;
        }
        if (queueRef.current.length === 0 && applied > 0) optsRef.current.onFlushed?.(applied);
        if (queueRef.current.length > 0) {
            if (timerRef.current) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => void flush(), backoffDelay(queueRef.current[0].attempts));
        }
    }, [commit]);

    useEffect(() => {
        const stored = readStorage();
        if (stored.length > 0) {
            commit(stored);
            void flush();
        }
        const onOnline = () => void flush();
        window.addEventListener("online", onOnline);
        return () => {
            window.removeEventListener("online", onOnline);
            if (timerRef.current) window.clearTimeout(timerRef.current);
        };
    }, [commit, flush]);

    const run = useCallback<ChairActionQueue["run"]>(
        async (action) => {
            const enqueue = () => {
                commit(mergeQueue(queueRef.current, { id: `${action.kind}:${action.reservationId}:${action.at}`, action, attempts: 1 }));
                if (timerRef.current) window.clearTimeout(timerRef.current);
                timerRef.current = window.setTimeout(() => void flush(), BASE_DELAY_MS);
            };
            if ((typeof navigator !== "undefined" && navigator.onLine === false) || queueRef.current.length > 0) {
                enqueue();
                return { state: "queued" };
            }
            try {
                const res = await optsRef.current.execute(action);
                return res.ok ? { state: "done" } : { state: "rejected", error: res.error };
            } catch (err) {
                if (!isNetworkError(err)) throw err;
                enqueue();
                return { state: "queued" };
            }
        },
        [commit, flush]
    );

    const pendingStatus = useMemo(() => {
        const map: Record<string, "IN_PROGRESS" | "CONFIRMED"> = {};
        for (const q of queue) if (q.action.kind === "status") map[q.action.reservationId] = q.action.status;
        return map;
    }, [queue]);

    return { pendingCount: queue.length, pendingStatus, run, flush };
}
