"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCheck } from "lucide-react";
import { EmptyState } from "@/app/admin/_kit/ui/EmptyState";
import { formatRelative } from "@/lib/format";
import { markStaffNotificationsReadAction } from "./actions";
import { BTN_SECONDARY, CARD, FOCUS_RING, ROW } from "../_lib/ui";

interface Item {
    id: string;
    title: string;
    message: string;
    linkUrl: string | null;
    isRead: boolean;
    createdAt: string;
}

/** Lista powiadomień pracownika z oznaczaniem jako przeczytane (pojedynczo i wszystkich). */
export function StaffNotificationsList({ items: initial }: { items: Item[] }) {
    const [items, setItems] = useState(initial);
    const [isPending, startTransition] = useTransition();
    const unread = items.filter((i) => !i.isRead).length;

    const markAll = () =>
        startTransition(async () => {
            await markStaffNotificationsReadAction();
            setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
        });

    const markOne = (id: string) => {
        setItems((prev) => prev.map((i) => (i.id === id ? { ...i, isRead: true } : i)));
        startTransition(async () => {
            await markStaffNotificationsReadAction(id);
        });
    };

    if (items.length === 0) {
        return <EmptyState title="Brak powiadomień" description="Tu pojawią się informacje o zmianach w Twoich wizytach." />;
    }

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-on-surface-variant tabular-nums">{unread > 0 ? `Nieprzeczytane: ${unread}` : "Wszystko przeczytane"}</p>
                {unread > 0 && (
                    <button type="button" onClick={markAll} disabled={isPending} className={BTN_SECONDARY}>
                        <CheckCheck className="w-4 h-4 text-primary" aria-hidden /> Oznacz wszystkie
                    </button>
                )}
            </div>
            <ul className={`${CARD} divide-y divide-outline-variant/30 overflow-hidden`}>
                {items.map((n) => {
                    const body = (
                        <>
                            <span aria-hidden className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.isRead ? "bg-transparent" : "bg-primary"}`} />
                            <span className="min-w-0 flex-1">
                                <span className={`block text-sm ${n.isRead ? "text-on-surface-variant" : "font-bold text-on-surface"}`}>{n.title}</span>
                                <span className="block text-sm text-on-surface-variant">{n.message}</span>
                                <span className="block text-xs text-on-surface-variant/70 mt-1">{formatRelative(n.createdAt)}</span>
                            </span>
                        </>
                    );
                    const cls = `${ROW} w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-surface-container-high transition-colors ${FOCUS_RING}`;
                    return (
                        <li key={n.id}>
                            {n.linkUrl ? (
                                <Link href={n.linkUrl} onClick={() => !n.isRead && markOne(n.id)} className={cls}>
                                    {body}
                                </Link>
                            ) : (
                                <button type="button" onClick={() => !n.isRead && markOne(n.id)} className={cls} aria-label={n.isRead ? n.title : `${n.title} — oznacz jako przeczytane`}>
                                    {body}
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
