"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { NavGroup } from "@/lib/admin/nav";

const STORAGE_KEY = "freshcut.admin.nav.expandedGroups";
const CHANGE_EVENT = "freshcut:nav-groups:change";

const EMPTY = "[]";

let memoryFallback: string | null = null;

function readRaw(): string {
    if (memoryFallback !== null) return memoryFallback;
    try {
        return window.localStorage.getItem(STORAGE_KEY) ?? EMPTY;
    } catch {
        return EMPTY;
    }
}

function subscribe(onChange: () => void) {
    const onStorage = (e: StorageEvent) => {
        if (e.key === STORAGE_KEY) onChange();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(CHANGE_EVENT, onChange);
    };
}

function parse(raw: string): NavGroup[] {
    try {
        const value: unknown = JSON.parse(raw);
        return Array.isArray(value) ? value.filter((v): v is NavGroup => typeof v === "string") : [];
    } catch {
        return [];
    }
}

/**
 * Stan rozwinięcia grup nawigacji zapisany w localStorage (per przeglądarka).
 * useSyncExternalStore: serwer i pierwszy render klienta widzą stan domyślny (brak błędu hydracji),
 * a zmiany synchronizują się między Sidebarem, BottomNav i innymi kartami.
 */
export function useNavGroupState() {
    const raw = useSyncExternalStore(subscribe, readRaw, () => EMPTY);
    const expanded = parse(raw);

    const toggle = useCallback((group: NavGroup) => {
        const current = parse(readRaw());
        const next = current.includes(group) ? current.filter((g) => g !== group) : [...current, group];
        const serialized = JSON.stringify(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, serialized);
        } catch {
            memoryFallback = serialized;
        }
        window.dispatchEvent(new Event(CHANGE_EVENT));
    }, []);

    return { expanded, toggle };
}
