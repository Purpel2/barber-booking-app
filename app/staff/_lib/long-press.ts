"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { longPressProgress } from "@/lib/staff/focus-chair";

/**
 * Akcja wyzwalana przytrzymaniem przycisku (np. wyjście z trybu fotela). Mysz, dotyk i klawiatura (przytrzymana Spacja / Enter).
 * Puszczenie przed czasem anuluje; postęp 0–1 do pierścienia lub paska.
 */
export function useLongPress(onComplete: () => void, requiredMs = 1500) {
    const [progress, setProgress] = useState(0);
    const startRef = useRef<number | null>(null);
    const rafRef = useRef<number | null>(null);
    const doneRef = useRef(onComplete);
    useEffect(() => {
        doneRef.current = onComplete;
    }, [onComplete]);

    const stop = useCallback(() => {
        startRef.current = null;
        if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        setProgress(0);
    }, []);

    const start = useCallback(() => {
        if (startRef.current != null) return;
        startRef.current = performance.now();
        const loop = () => {
            if (startRef.current == null) return;
            const p = longPressProgress(performance.now() - startRef.current, requiredMs);
            setProgress(p);
            if (p >= 1) {
                stop();
                doneRef.current();
                return;
            }
            rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
    }, [requiredMs, stop]);

    useEffect(() => stop, [stop]);

    return {
        progress,
        handlers: {
            onPointerDown: (e: PointerEvent<HTMLElement>) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                start();
            },
            onPointerUp: stop,
            onPointerCancel: stop,
            onPointerLeave: stop,
            onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
            onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
                if (e.key !== " " && e.key !== "Enter") return;
                e.preventDefault();
                if (!e.repeat) start();
            },
            onKeyUp: (e: KeyboardEvent<HTMLElement>) => {
                if (e.key === " " || e.key === "Enter") stop();
            },
            onBlur: stop,
        },
    };
}
