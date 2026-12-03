"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Settings, Trash2 } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { markNotificationAsRead, markAllNotificationsAsRead, deleteNotification, clearAllNotifications } from "../actions";
import NotificationSettingsModal from "./NotificationSettingsModal";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { NotificationRow, notificationHref, type InboxNotification } from "@/app/components/notifications/NotificationRow";
import { DAY_BUCKET_LABEL, INBOX_TABS, groupByDay, inboxTabOf, type InboxTab } from "@/lib/notifications/inbox";
import { btnDanger } from "@/lib/ui/buttons";

export type NotificationItem = InboxNotification & { createdAt: Date };

interface NotificationsClientProps {
    initialNotifications: NotificationItem[];
    initialUnreadCount: number;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TOOL_BTN = `min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors ${FOCUS}`;

/** Skrzynka powiadomień: zakładki Wizyty / Klub VIP / Od salonu z licznikiem nieprzeczytanych, grupowanie po dniach i wyróżnienie nieprzeczytanych. */
export default function NotificationsClient({ initialNotifications, initialUnreadCount }: NotificationsClientProps) {
    const router = useRouter();
    const [notifications, setNotifications] = useState<NotificationItem[]>(initialNotifications);
    const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
    const [tab, setTab] = useState<InboxTab>("ALL");
    const [onlyUnread, setOnlyUnread] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isClearAllConfirmOpen, setIsClearAllConfirmOpen] = useState(false);
    const [isPending, startTransition] = useTransition();
    const [now] = useState(() => new Date());

    const markRead = (id: string) =>
        startTransition(async () => {
            const res = await markNotificationAsRead(id);
            if (!res.success) return;
            setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
            setUnreadCount((prev) => Math.max(0, prev - 1));
        });

    const markAll = () =>
        startTransition(async () => {
            const res = await markAllNotificationsAsRead();
            if (!res.success) return;
            setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
            setUnreadCount(0);
            notify.success("Wszystkie powiadomienia oznaczone jako przeczytane.");
        });

    const remove = (id: string) =>
        startTransition(async () => {
            const res = await deleteNotification(id);
            if (!res.success) return;
            const target = notifications.find((n) => n.id === id);
            if (target && !target.isRead) setUnreadCount((prev) => Math.max(0, prev - 1));
            setNotifications((prev) => prev.filter((n) => n.id !== id));
        });

    const open = (item: InboxNotification) => {
        if (!item.isRead) markRead(item.id);
        const href = notificationHref(item);
        if (href) router.push(href);
    };

    const unreadByTab = useMemo(() => {
        const counts: Record<InboxTab, number> = { ALL: 0, VISITS: 0, VIP: 0, SALON: 0 };
        for (const n of notifications) {
            if (n.isRead) continue;
            counts.ALL++;
            counts[inboxTabOf(n.type)]++;
        }
        return counts;
    }, [notifications]);

    const filtered = notifications.filter((n) => (tab === "ALL" || inboxTabOf(n.type) === tab) && (!onlyUnread || !n.isRead));
    const groups = groupByDay(filtered, now);

    return (
        <div className="w-full space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div role="tablist" aria-label="Rodzaj powiadomień" className="flex gap-1 p-1 rounded-2xl bg-surface-container border border-surface-container-high overflow-x-auto">
                    {INBOX_TABS.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={tab === t.id}
                            onClick={() => setTab(t.id)}
                            className={`min-h-11 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-2 cursor-pointer transition-colors ${FOCUS} ${
                                tab === t.id ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"
                            }`}
                        >
                            {t.label}
                            {unreadByTab[t.id] > 0 && (
                                <span className={`min-w-5 h-5 px-1.5 rounded-full text-xs font-black inline-flex items-center justify-center tabular-nums ${tab === t.id ? "bg-on-primary text-primary" : "bg-primary/20 text-primary"}`}>
                                    {unreadByTab[t.id]}
                                    <span className="sr-only"> nieprzeczytane</span>
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                    <button
                        type="button"
                        role="switch"
                        aria-checked={onlyUnread}
                        onClick={() => setOnlyUnread((v) => !v)}
                        className={`${TOOL_BTN} text-on-surface-variant hover:text-on-surface`}
                    >
                        <span className={`w-8 h-5 rounded-full p-0.5 flex items-center transition-colors ${onlyUnread ? "bg-primary" : "bg-surface-container-highest"}`} aria-hidden>
                            <span className={`w-4 h-4 rounded-full bg-background transition-transform ${onlyUnread ? "translate-x-3" : ""}`} />
                        </span>
                        Tylko nieprzeczytane
                    </button>
                    {unreadCount > 0 && (
                        <button type="button" onClick={markAll} disabled={isPending} className={`${TOOL_BTN} text-primary hover:bg-primary/10`}>
                            <CheckCheck className="w-4 h-4" aria-hidden /> Oznacz wszystkie
                        </button>
                    )}
                    <button type="button" onClick={() => setIsSettingsOpen(true)} aria-label="Ustawienia powiadomień" className={`${TOOL_BTN} min-w-11 justify-center text-on-surface-variant hover:text-on-surface`}>
                        <Settings className="w-4 h-4" aria-hidden />
                    </button>
                    {notifications.length > 0 && (
                        <button type="button" onClick={() => setIsClearAllConfirmOpen(true)} disabled={isPending} aria-label="Wyczyść wszystkie powiadomienia" className={btnDanger("icon")}>
                            <Trash2 className="w-4 h-4" aria-hidden />
                        </button>
                    )}
                </div>
            </div>

            {groups.length === 0 ? (
                <div className="rounded-2xl border border-surface-container-high bg-surface-container p-10 text-center" role="status">
                    <span className="w-12 h-12 rounded-2xl bg-surface-container-high mx-auto flex items-center justify-center text-on-surface-variant mb-3" aria-hidden>
                        <Bell className="w-6 h-6" />
                    </span>
                    <p className="font-bold text-on-surface">{onlyUnread ? "Wszystko przeczytane" : "Brak powiadomień"}</p>
                    <p className="text-xs text-on-surface-variant mt-1">
                        {onlyUnread ? "Nie masz nieprzeczytanych powiadomień w tej zakładce." : "Tu pojawią się potwierdzenia wizyt, przypomnienia i wiadomości od salonu."}
                    </p>
                </div>
            ) : (
                <div className="space-y-5">
                    {groups.map((g) => (
                        <section key={g.bucket} aria-label={DAY_BUCKET_LABEL[g.bucket]}>
                            <h2 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2 px-1">{DAY_BUCKET_LABEL[g.bucket]}</h2>
                            <div className="rounded-2xl border border-surface-container-high bg-surface-container overflow-hidden divide-y divide-surface-container-high/70">
                                {g.items.map((item) => (
                                    <NotificationRow key={item.id} item={item} now={now} onOpen={open} onMarkRead={markRead} onDelete={remove} />
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            )}

            <NotificationSettingsModal key={String(isSettingsOpen)} isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

            <ConfirmDestructive
                isOpen={isClearAllConfirmOpen}
                title="Wyczyścić powiadomienia?"
                description="Usuniemy całą historię powiadomień. Wizyty i zgłoszenia zostaną bez zmian."
                confirmButtonText="Wyczyść wszystkie"
                onConfirm={async () => {
                    startTransition(async () => {
                        const res = await clearAllNotifications();
                        if (!res.success) return;
                        setNotifications([]);
                        setUnreadCount(0);
                        setIsClearAllConfirmOpen(false);
                        notify.success("Historia powiadomień wyczyszczona.");
                    });
                }}
                onClose={() => setIsClearAllConfirmOpen(false)}
            />
        </div>
    );
}
