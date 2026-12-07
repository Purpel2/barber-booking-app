"use client";

import Link from "next/link";
import { CalendarCheck, CalendarX, Check, ChevronRight, Clock, CreditCard, Crown, Hourglass, Megaphone, MessageSquare, Tag, Trash2, TriangleAlert } from "lucide-react";
import { actionLabelFor, relativeTime, type NotificationKind } from "@/lib/notifications/inbox";

export interface InboxNotification {
    id: string;
    title: string;
    message: string;
    type: NotificationKind;
    linkUrl: string | null;
    isRead: boolean;
    createdAt: Date | string;
}

const TYPE_ICON: Record<NotificationKind, { icon: typeof CalendarCheck; cls: string; label: string }> = {
    APPOINTMENT: { icon: CalendarCheck, cls: "text-primary", label: "Rezerwacja" },
    CANCELLATION: { icon: CalendarX, cls: "text-danger-fg", label: "Odwołanie" },
    PAYMENT: { icon: CreditCard, cls: "text-success-fg", label: "Płatność" },
    SUBSCRIPTION: { icon: Crown, cls: "text-primary", label: "Klub VIP" },
    WAITLIST: { icon: Hourglass, cls: "text-primary", label: "Lista oczekujących" },
    WARNING: { icon: TriangleAlert, cls: "text-warning-fg", label: "Ostrzeżenie" },
    MESSAGE: { icon: MessageSquare, cls: "text-primary", label: "Wiadomość" },
    PROMOTION: { icon: Tag, cls: "text-success-fg", label: "Promocja" },
    SCHEDULE_CHANGE: { icon: Clock, cls: "text-warning-fg", label: "Zmiana od salonu" },
    ANNOUNCEMENT: { icon: Megaphone, cls: "text-on-surface-variant", label: "Od salonu" },
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

/** Link wewnętrzny z powiadomienia (stare wpisy miewają JSON albo link do samej skrzynki). */
export function notificationHref(n: Pick<InboxNotification, "linkUrl">): string | null {
    const url = n.linkUrl;
    if (!url || url.startsWith("{") || url.startsWith("/profile/notifications?id=")) return null;
    return url;
}

/**
 * Wiersz skrzynki: nieprzeczytane — złoty pasek z lewej i pogrubiony tytuł; typ powiadomienia oznacza ikona.
 * `compact` = lista pod dzwonkiem (bez akcji usuwania).
 */
export function NotificationRow({
    item,
    now,
    compact = false,
    onOpen,
    onMarkRead,
    onDelete,
}: {
    item: InboxNotification;
    now: Date;
    compact?: boolean;
    onOpen: (item: InboxNotification) => void;
    onMarkRead?: (id: string) => void;
    onDelete?: (id: string) => void;
}) {
    const meta = TYPE_ICON[item.type] ?? TYPE_ICON.ANNOUNCEMENT;
    const Icon = meta.icon;
    const href = notificationHref(item);
    const unread = !item.isRead;
    const created = new Date(item.createdAt);

    return (
        <div
            onClick={() => onOpen(item)}
            className={`group relative flex gap-3 cursor-pointer ${compact ? "px-4 py-3" : "p-4"} transition-colors hover:bg-surface-container-high/50 ${
                unread ? "bg-primary/5" : ""
            }`}
            data-testid="notification-row"
            data-unread={unread ? "true" : undefined}
        >
            {unread && <span aria-hidden className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-primary" />}
            <span className="w-9 h-9 shrink-0 rounded-xl bg-surface-container-high border border-outline-variant/30 flex items-center justify-center" aria-hidden>
                <Icon className={`w-4 h-4 ${meta.cls}`} />
            </span>
            <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onOpen(item);
                        }}
                        className={`text-left text-sm min-w-0 truncate cursor-pointer rounded ${FOCUS} ${unread ? "font-bold text-on-surface" : "font-medium text-on-surface/85"}`}
                    >
                        <span className="sr-only">{meta.label}{unread ? ", nowe" : ""}: </span>
                        {item.title}
                    </button>
                    <time dateTime={created.toISOString()} suppressHydrationWarning className="text-xs text-on-surface-variant shrink-0 tabular-nums">
                        {relativeTime(created, now)}
                    </time>
                </div>
                <p className={`text-xs text-on-surface-variant leading-relaxed mt-0.5 ${compact ? "line-clamp-2" : "line-clamp-3"}`}>{item.message}</p>
                {!compact && (href || onMarkRead || onDelete) && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                        {href && (
                            <Link
                                href={href}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (unread) onMarkRead?.(item.id);
                                }}
                                className={`min-h-11 -ml-2 px-2 rounded-xl inline-flex items-center gap-1 text-xs font-bold text-primary hover:bg-primary/10 ${FOCUS}`}
                            >
                                {actionLabelFor(item.type, href)} <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                            </Link>
                        )}
                        <span className="ml-auto flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                            {unread && onMarkRead && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onMarkRead(item.id);
                                    }}
                                    aria-label={`Oznacz jako przeczytane: ${item.title}`}
                                    className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-primary hover:bg-surface-container-high cursor-pointer ${FOCUS}`}
                                >
                                    <Check className="w-4 h-4" aria-hidden />
                                </button>
                            )}
                            {onDelete && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onDelete(item.id);
                                    }}
                                    aria-label={`Usuń powiadomienie: ${item.title}`}
                                    className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high cursor-pointer ${FOCUS}`}
                                >
                                    <Trash2 className="w-4 h-4" aria-hidden />
                                </button>
                            )}
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}
