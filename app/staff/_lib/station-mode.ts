"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { privacyBehaviour, type PrivacyDefault } from "@/lib/staff/settings";
import { useStaffSettings } from "./staff-settings-context";

const STORAGE_KEY = "freshcut.staff.stationMode";
const CHANGE_EVENT = "freshcut:station-mode";

/** Wybór tego urządzenia: "1" / "0", albo null, gdy urządzenie nie ma własnego wyboru (obowiązuje domyślny z Ustawień). */
function readStationChoice(): string | null {
    try {
        return window.localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

function subscribe(onChange: () => void): () => void {
    window.addEventListener("storage", onChange);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(CHANGE_EVENT, onChange);
    };
}

/** Zapisuje tryb stanowiska na tym urządzeniu i powiadamia inne komponenty o zmianie. */
export function setStationMode(enabled: boolean): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
    } catch {
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Stan trybu stanowiska: wybór na tym urządzeniu, a bez niego wartość domyślna z ustawień konta.
 * Na serwerze i w pierwszym renderze wyłączony (bez błędu hydracji).
 */
export function useStationMode(): { enabled: boolean; setEnabled: (v: boolean) => void; toggle: () => void; isDeviceChoice: boolean } {
    const { stationModeDefault } = useStaffSettings();
    const choice = useSyncExternalStore(subscribe, readStationChoice, () => "server");
    const enabled = choice === "server" ? false : choice === null ? stationModeDefault : choice === "1";
    return { enabled, setEnabled: setStationMode, toggle: () => setStationMode(!enabled), isDeviceChoice: choice === "1" || choice === "0" };
}

/** Usuwa wybór urządzenia — wraca domyślny tryb z Ustawień. */
export function resetStationModeChoice(): void {
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Screen Wake Lock: ekran tabletu nie gaśnie, gdy tryb jest aktywny. Przeglądarka zwalnia blokadę po ukryciu
 * karty — odnawiamy ją przy powrocie (visibilitychange). Brak wsparcia API = cichy brak efektu.
 */
export function useScreenWakeLock(active: boolean): { held: boolean } {
    const [held, setHeld] = useState(false);

    useEffect(() => {
        if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
        let sentinel: WakeLockSentinel | null = null;
        let disposed = false;

        const acquire = async () => {
            if (disposed || document.visibilityState !== "visible") return;
            if (sentinel && !sentinel.released) return;
            try {
                sentinel = await navigator.wakeLock.request("screen");
                if (disposed) {
                    await sentinel.release();
                    return;
                }
                setHeld(true);
                sentinel.addEventListener("release", () => setHeld(false));
            } catch {
                setHeld(false);
            }
        };

        void acquire();
        const onVisibility = () => void acquire();
        document.addEventListener("visibilitychange", onVisibility);
        return () => {
            disposed = true;
            document.removeEventListener("visibilitychange", onVisibility);
            if (sentinel && !sentinel.released) void sentinel.release().catch(() => undefined);
        };
    }, [active]);

    return { held: active && held };
}

/**
 * Maskowanie kwot (ustawienie domyślne `privacyBehaviour` z ustawień konta).
 * AUTO: zamaskowane w trybie stanowiska, widoczne poza nim. „Ukryj” / „Pokaż” działa zawsze; tam, gdzie
 * maska jest domyślna, odsłonięcie wraca do maski po `revealMs`. Zmiana trybu lub ustawienia przywraca stan domyślny.
 */
export function usePrivacyMask(stationEnabled: boolean, revealMs = 15_000, modeOverride?: PrivacyDefault): { masked: boolean; reveal: () => void; hide: () => void } {
    const settingsMode = useStaffSettings().privacyDefault;
    const mode = modeOverride ?? settingsMode;
    const behaviour = privacyBehaviour(mode, stationEnabled);
    const key = `${mode}|${stationEnabled}`;
    const [state, setState] = useState({ key, masked: behaviour.initiallyMasked });
    let current = state;
    if (state.key !== key) {
        current = { key, masked: behaviour.initiallyMasked };
        setState(current);
    }

    const autoRemask = behaviour.autoRemask && !current.masked;
    useEffect(() => {
        if (!autoRemask) return;
        const id = window.setTimeout(() => setState((s) => ({ ...s, masked: true })), revealMs);
        return () => window.clearTimeout(id);
    }, [autoRemask, revealMs]);

    return {
        masked: current.masked,
        reveal: () => setState({ key, masked: false }),
        hide: () => setState({ key, masked: true }),
    };
}

/** Bezczynność: po `ms` bez dotyku/klawiatury wywołuje `onIdle` (np. powrót do „Dziś”). */
export function useIdleCallback(active: boolean, onIdle: () => void, ms = 120_000): void {
    const onIdleRef = useRef(onIdle);
    useEffect(() => {
        onIdleRef.current = onIdle;
    }, [onIdle]);

    useEffect(() => {
        if (!active) return;
        let timer = window.setTimeout(() => onIdleRef.current(), ms);
        const reset = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => onIdleRef.current(), ms);
        };
        const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
        events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
        return () => {
            window.clearTimeout(timer);
            events.forEach((e) => window.removeEventListener(e, reset));
        };
    }, [active, ms]);
}
