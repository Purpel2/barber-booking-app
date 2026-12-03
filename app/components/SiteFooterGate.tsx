"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

const WORKSPACE_PREFIXES = ["/profile"];

/**
 * Pokazuje stopkę witryny poza panelem klienta na desktopie, gdzie stopkę renderuje przewijany obszar treści (ProfileScrollArea).
 */
export function SiteFooterGate({ children }: { children: ReactNode }) {
    const pathname = usePathname() ?? "";
    const isWorkspace = WORKSPACE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
    return <div className={isWorkspace ? "lg:hidden" : "contents"}>{children}</div>;
}
