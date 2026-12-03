"use client";

import React, { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

function detectMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || nav.platform || "";
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** true na macOS/iOS. Na serwerze i w pierwszym renderze false (→ „Ctrl”), bez błędu hydracji. */
export function useIsMacPlatform(): boolean {
  return useSyncExternalStore(noopSubscribe, detectMac, () => false);
}

const KEY = "inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-md border border-outline-variant/40 bg-surface-container-high font-label text-xs font-medium leading-none text-on-surface-variant";

/** Pojedynczy klawisz w podpowiedzi skrótu klawiszowego. */
export function Kbd({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <kbd className={`${KEY} ${className}`}>{children}</kbd>;
}

export interface ShortcutKeysProps {
  keys: string[];
  className?: string;
}

/** Skrót klawiszowy zależny od platformy: „Ctrl K” na Windows, „⌘ K” na Mac. */
export function ShortcutKeys({ keys, className = "" }: ShortcutKeysProps) {
  const isMac = useIsMacPlatform();
  const labels = keys.map((k) => (k === "mod" ? (isMac ? "⌘" : "Ctrl") : k));
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-label={labels.join("+")}>
      {labels.map((l, i) => (
        <Kbd key={`${l}-${i}`}>{l}</Kbd>
      ))}
    </span>
  );
}
