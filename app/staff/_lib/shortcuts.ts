"use client";

import { useEffect, useRef } from "react";

export type ChairShortcut = "next" | "prev" | "start" | "checkout" | "break" | "late" | "cancel";

const KEY_MAP: Record<string, ChairShortcut> = {
    j: "next",
    k: "prev",
    s: "start",
    r: "checkout",
    b: "break",
    l: "late",
    escape: "cancel",
};

export interface ShortcutEventLike {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    isComposing?: boolean;
    repeat?: boolean;
    target: EventTarget | null;
}

export interface ShortcutEnvironment {
    finePointer: boolean;
    dialogOpen: boolean;
}

function isTypingTarget(target: EventTarget | null): boolean {
    if (!target || typeof target !== "object") return false;
    const el = target as { tagName?: string; isContentEditable?: boolean };
    const tag = el.tagName?.toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || Boolean(el.isContentEditable);
}

/**
 * Czysta decyzja: który skrót (albo żaden). Zabezpieczenia: modyfikatory (Ctrl/⌘/Alt należą do przeglądarki
 * i palety), pisanie w polu, kompozycja IME, autopowtarzanie, otwarte okno dialogowe, ekran dotykowy.
 */
export function resolveChairShortcut(e: ShortcutEventLike, env: ShortcutEnvironment): ChairShortcut | null {
    if (!env.finePointer || env.dialogOpen) return null;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return null;
    if (isTypingTarget(e.target) && e.key !== "Escape") return null;
    return KEY_MAP[e.key.toLowerCase()] ?? null;
}

/** Podpina skróty do okna; `handler` zwraca true, gdy skrót został obsłużony (wtedy preventDefault). */
export function useChairShortcuts(enabled: boolean, handler: (shortcut: ChairShortcut) => boolean): void {
    const handlerRef = useRef(handler);
    useEffect(() => {
        handlerRef.current = handler;
    });

    useEffect(() => {
        if (!enabled) return;
        const onKeyDown = (e: KeyboardEvent) => {
            const shortcut = resolveChairShortcut(e, {
                finePointer: window.matchMedia("(pointer: fine)").matches,
                dialogOpen: Boolean(document.querySelector('[role="dialog"], [aria-modal="true"]')),
            });
            if (shortcut && handlerRef.current(shortcut)) e.preventDefault();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [enabled]);
}
