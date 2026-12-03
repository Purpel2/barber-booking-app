"use client";

import { useEffect } from "react";

let locks = 0;
let previousOverflow = "";

/** Blokuje przewijanie strony pod oknem; zwraca funkcję zwalniającą blokadę (wspólny licznik dla wielu okien). */
export function acquireScrollLock(): () => void {
    if (typeof document === "undefined") return () => undefined;
    if (locks === 0) {
        previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
    }
    locks += 1;
    let released = false;
    return () => {
        if (released) return;
        released = true;
        locks = Math.max(0, locks - 1);
        if (locks === 0) document.body.style.overflow = previousOverflow;
    };
}

/** Blokuje przewijanie tła, dopóki `active` jest prawdą. */
export function useScrollLock(active: boolean): void {
    useEffect(() => {
        if (!active) return;
        return acquireScrollLock();
    }, [active]);
}

