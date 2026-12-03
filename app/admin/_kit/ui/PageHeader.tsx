"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, resolveNavMatch } from "@/lib/admin/nav";

export interface BreadcrumbItem {
    label: string;
    href?: string;
}

export interface PageHeaderProps {
    title: string | React.ReactNode;
    subtitle?: string | React.ReactNode;
    eyebrow?: React.ReactNode | false;
    badge?: React.ReactNode;
    breadcrumbs?: BreadcrumbItem[];
    actions?: React.ReactNode;
    className?: string;
    titleClassName?: string;
}

/** Nagłówek strony panelu: złota etykieta (font-label, wersaliki) i tytuł font-headline. */
export function PageHeader({ title, subtitle, eyebrow, badge, breadcrumbs, actions, className = "", titleClassName = "" }: PageHeaderProps) {
    const pathname = usePathname();
    const autoEyebrow = React.useMemo(() => {
        const match = pathname ? resolveNavMatch(pathname) : undefined;
        return match ? NAV_GROUPS.find((g) => g.id === match.group)?.label : undefined;
    }, [pathname]);
    const label = eyebrow === false ? null : eyebrow ?? autoEyebrow;

    return (
        <header className={`flex flex-col gap-3 pb-6 border-b border-surface-container-high/60 min-w-0 ${className}`}>
            {breadcrumbs && breadcrumbs.length > 0 && (
                <nav aria-label="Nawigacja okruszkowa" className="flex flex-wrap items-center gap-1.5 text-xs text-on-surface-variant font-medium">
                    {breadcrumbs.map((crumb, idx) => {
                        const isLast = idx === breadcrumbs.length - 1;
                        return (
                            <React.Fragment key={crumb.label + idx}>
                                {idx > 0 && <span className="opacity-40 select-none" aria-hidden>/</span>}
                                {crumb.href && !isLast ? (
                                    <Link href={crumb.href} className="min-h-11 inline-flex items-center hover:text-primary transition-colors">
                                        {crumb.label}
                                    </Link>
                                ) : (
                                    <span className={isLast ? "text-on-surface font-semibold" : ""}>{crumb.label}</span>
                                )}
                            </React.Fragment>
                        );
                    })}
                </nav>
            )}

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 min-w-0">
                <div className="min-w-0">
                    {label && <p className="font-label text-xs uppercase tracking-[0.2em] text-primary mb-1.5">{label}</p>}
                    <div className="flex items-center gap-3 flex-wrap min-w-0">
                        <h1 className={`font-headline font-black text-2xl sm:text-3xl tracking-tight text-on-surface wrap-break-word ${titleClassName}`}>{title}</h1>
                        {badge && <div className="shrink-0">{badge}</div>}
                    </div>
                    {subtitle && <p className="text-sm text-on-surface-variant mt-1.5 max-w-3xl">{subtitle}</p>}
                </div>

                {actions && <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">{actions}</div>}
            </div>
        </header>
    );
}

