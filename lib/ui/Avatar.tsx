"use client";

import { useState } from "react";
import Image from "next/image";
import { User } from "lucide-react";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
export type AvatarShape = "circle" | "rounded";
export type AvatarStatus = "online" | "busy" | "away" | "offline";

export interface AvatarProps {
    src?: string | null;
    name?: string | null;
    seed?: string | null;
    size?: AvatarSize;
    shape?: AvatarShape;
    status?: AvatarStatus;
    className?: string;
    alt?: string;
}

const FIRST_LETTER_RE = new RegExp("\\p{L}", "u");

/**
 * Pierwsze słowo nazwy (imię) po normalizacji białych znaków.
 */
function getFirstNameToken(name?: string | null): string {
    if (!name) return "";
    return name.trim().split(/\s+/)[0] ?? "";
}

/**
 * Zwraca WYŁĄCZNIE pierwszą literę imienia (jeden znak, wielka litera) z obsługą polskich znaków.
 * Znaki niebędące literami na początku (np. "(", "@", cyfry) są pomijane.
 * @example "Łukasz Kowalski" -> "Ł"
 * @example "jan" -> "J"
 * @example "" -> ""
 */
export function getInitials(name?: string | null): string {
    const firstName = getFirstNameToken(name);
    if (!firstName) return "";
    const letter = firstName.match(FIRST_LETTER_RE)?.[0] ?? Array.from(firstName)[0] ?? "";
    return letter.toLocaleUpperCase("pl-PL");
}

const HUE_START = 45;
const HUE_SPAN = 300;

export interface AvatarColors {
    hue: number;
    background: string;
    border: string;
    color: string;
}

/** FNV-1a 32-bit — szybki, równomierny hash tekstu. */
function hashString(value: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < value.length; i++) {
        h ^= value.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

/** Normalizacja ziarna: bez wielkości liter i nadmiarowych spacji („  Jan  KOWALSKI” = „jan kowalski”). */
export function normalizeAvatarSeed(seed?: string | null): string {
    return (seed ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pl-PL");
}

/** Odcień 45°–345° (bez czerwieni) dla ziarna; null, gdy ziarna brak. */
export function getAvatarHue(seed?: string | null): number | null {
    const key = normalizeAvatarSeed(seed);
    if (!key) return null;
    return HUE_START + (hashString(key) % (HUE_SPAN * 10)) / 10;
}

/** Kolory awatara bez zdjęcia albo null (brak ziarna → neutralny wariant). */
export function getAvatarColors(seed?: string | null): AvatarColors | null {
    const hue = getAvatarHue(seed);
    if (hue === null) return null;
    return {
        hue,
        background: `oklch(0.32 0.06 ${hue})`,
        border: `oklch(0.45 0.08 ${hue})`,
        color: `oklch(0.87 0.09 ${hue})`,
    };
}

const NEUTRAL_AVATAR = "bg-surface-container-high text-on-surface-variant border-surface-container-highest";

const SIZE_CONFIG: Record<
    AvatarSize,
    {
        box: string;
        text: string;
        icon: string;
        statusDot: string;
        imgSizes: string;
    }
> = {
    xs: {
        box: "w-5 h-5",
        text: "text-xs font-bold leading-none",
        icon: "w-3 h-3",
        statusDot: "w-1.5 h-1.5",
        imgSizes: "20px",
    },
    sm: {
        box: "w-6 h-6",
        text: "text-xs font-bold leading-none",
        icon: "w-3.5 h-3.5",
        statusDot: "w-2 h-2",
        imgSizes: "24px",
    },
    md: {
        box: "w-8 h-8",
        text: "text-xs font-semibold leading-none",
        icon: "w-4 h-4",
        statusDot: "w-2.5 h-2.5",
        imgSizes: "32px",
    },
    lg: {
        box: "w-10 h-10",
        text: "text-sm font-bold leading-none",
        icon: "w-5 h-5",
        statusDot: "w-3 h-3",
        imgSizes: "40px",
    },
    xl: {
        box: "w-16 h-16",
        text: "text-xl font-bold leading-none",
        icon: "w-8 h-8",
        statusDot: "w-4 h-4",
        imgSizes: "64px",
    },
    "2xl": {
        box: "w-24 h-24",
        text: "text-3xl font-bold leading-none",
        icon: "w-12 h-12",
        statusDot: "w-5 h-5",
        imgSizes: "96px",
    },
};

const STATUS_COLOR_CONFIG: Record<AvatarStatus, string> = {
    online: "bg-success ring-surface-container-lowest",
    busy: "bg-danger ring-surface-container-lowest",
    away: "bg-warning ring-surface-container-lowest",
    offline: "bg-on-surface-variant ring-surface-container-lowest",
};

/**
 * KANONICZNY komponent awatara osoby (klient, fryzjer, administrator) dla całej aplikacji.
 * Nie renderuj awatarów ręcznie (<Image> + inicjały) — zawsze używaj tego komponentu.
 *
 * Uniwersalny komponent awatara osoby (klienta, fryzjera, administratora).
 * Obsługuje wgrywane zdjęcia, fallbacki inicjałów z deterministycznym kolorem
 * oraz ikony neutralne, zapobiegając pustym miejscom przy błędzie ładowania.
 */
export function Avatar({
    src,
    name,
    seed,
    size = "md",
    shape = "circle",
    status,
    className = "",
    alt,
}: AvatarProps) {
    const [erroredSrc, setErroredSrc] = useState<string | null>(null);

    const cfg = SIZE_CONFIG[size] || SIZE_CONFIG.md;
    const shapeCls = shape === "circle" ? "rounded-full" : size === "xl" || size === "2xl" ? "rounded-2xl" : "rounded-xl";
    const initials = getInitials(name);
    const colors = getAvatarColors(seed || name);
    const isImageAvailable = Boolean(src && src.trim() && erroredSrc !== src);

    const isBase64 = Boolean(src && src.startsWith("data:image/"));

    return (
        <div
            className={`relative inline-flex items-center justify-center shrink-0 select-none overflow-hidden border ${cfg.box} ${shapeCls} ${
                isImageAvailable ? "bg-surface-container-high border-outline-variant/30" : colors ? "" : NEUTRAL_AVATAR
            } ${className}`}
            style={!isImageAvailable && colors ? { backgroundColor: colors.background, borderColor: colors.border, color: colors.color } : undefined}
            role="img"
            aria-label={alt || name || "Awatar użytkownika"}
        >
            {isImageAvailable ? (
                <Image
                    src={src!}
                    alt={alt || name || "Awatar"}
                    fill
                    sizes={cfg.imgSizes}
                    className="object-cover object-[50%_10%]"
                    onError={() => setErroredSrc(src || null)}
                    unoptimized={isBase64}
                />
            ) : initials ? (
                <span aria-hidden className={`font-label uppercase tabular-nums ${cfg.text}`}>{initials}</span>
            ) : (
                <User className={`${cfg.icon} ${colors ? "opacity-80" : "text-on-surface-variant/70"}`} />
            )}

            {status && (
                <span
                    className={`absolute bottom-0 right-0 rounded-full ring-2 ${cfg.statusDot} ${STATUS_COLOR_CONFIG[status]}`}
                    aria-label={`Status: ${status}`}
                />
            )}
        </div>
    );
}

