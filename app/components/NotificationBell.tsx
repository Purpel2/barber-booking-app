"use client";

import { useState, useRef, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ChevronRight, Loader2, Settings } from "lucide-react";
import { getUserNotifications, getNewNotificationsSinceAction, markNotificationAsRead, markAllNotificationsAsRead } from "@/app/(site)/profile/notifications/actions";
import { notify } from "@/lib/ui/notify";
import NotificationSettingsModal from "@/app/(site)/profile/notifications/_components/NotificationSettingsModal";
import { NotificationRow, notificationHref, type InboxNotification } from "@/app/components/notifications/NotificationRow";
import { badgeCount } from "@/lib/notifications/inbox";

export type NotificationItem = InboxNotification & { createdAt: Date };

interface NotificationBellProps {
    initialUnreadCount?: number;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const POLL_MS = 45_000;

/**
 * Dzwonek w nawigacji: czerwona kropka z liczbą nieprzeczytanych, jedno mrugnięcie przy nowym powiadomieniu
 * (bez ciągłego migania; wyłączone przy „ograniczonym ruchu”), lista 5 ostatnich w stylu skrzynki.
 * Co 45 s (gdy karta jest widoczna) sprawdza nowe powiadomienia i pokazuje toast z tytułem.
 */
export default function NotificationBell({ initialUnreadCount = 0 }: NotificationBellProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
    const [notifications, setNotifications] = useState<NotificationItem[] | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isPending, startTransition] = useTransition();
    const [openedAt, setOpenedAt] = useState(() => new Date());
    const [blinkKey, setBlinkKey] = useState(0);
    const [lastCount, setLastCount] = useState(initialUnreadCount);
    if (initialUnreadCount !== lastCount) {
        setLastCount(initialUnreadCount);
        setUnreadCount(initialUnreadCount);
        if (initialUnreadCount > lastCount) setBlinkKey((k) => k + 1);
    }

    const dropdownRef = useRef<HTMLDivElement>(null);
    const router = useRouter();

    useEffect(() => {
        let since = new Date().toISOString();
        const check = async () => {
            if (document.visibilityState !== "visible") return;
            const res = await getNewNotificationsSinceAction(since);
            since = res.checkedAt;
            if (res.items.length === 0) return;
            for (const item of [...res.items].reverse()) notify.info(item.title);
            setUnreadCount(res.unreadCount);
            setBlinkKey((k) => k + 1);
            setNotifications(null);
            router.refresh();
        };
        const id = window.setInterval(check, POLL_MS);
        return () => window.clearInterval(id);
    }, [router]);

    useEffect(() => {
        if (!isOpen) return;
        const onDown = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setIsOpen(false);
        };
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setIsOpen(false);
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [isOpen]);

    const handleToggle = async () => {
        const next = !isOpen;
        setIsOpen(next);
        if (!next) return;
        setOpenedAt(new Date());
        setIsLoading(notifications === null);
        try {
            const res = await getUserNotifications();
            setNotifications(res.notifications as NotificationItem[]);
            setUnreadCount(res.unreadCount);
        } finally {
            setIsLoading(false);
        }
    };

    const markAll = () =>
        startTransition(async () => {
            await markAllNotificationsAsRead();
            setNotifications((prev) => prev?.map((n) => ({ ...n, isRead: true })) ?? prev);
            setUnreadCount(0);
        });

    const openItem = (item: InboxNotification) => {
        if (!item.isRead) {
            startTransition(async () => {
                await markNotificationAsRead(item.id);
                setNotifications((prev) => prev?.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)) ?? prev);
                setUnreadCount((c) => Math.max(0, c - 1));
            });
        }
        setIsOpen(false);
        router.push(notificationHref(item) ?? "/profile/notifications");
    };

    const count = badgeCount(unreadCount);

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                type="button"
                onClick={handleToggle}
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                aria-label={unreadCount > 0 ? `Powiadomienia, nieprzeczytane: ${unreadCount}` : "Powiadomienia"}
                className={`relative min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface/80 hover:text-primary transition-colors cursor-pointer ${FOCUS}`}
            >
                <Bell className="w-5 h-5" aria-hidden />
                {count && (
                    <span aria-hidden className="absolute top-1.5 right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-danger-solid text-on-danger text-xs leading-none font-bold tabular-nums inline-flex items-center justify-center ring-2 ring-background">
                        {count}
                        <span key={blinkKey} className={`absolute inset-0 rounded-full bg-danger-solid motion-reduce:hidden ${blinkKey > 0 ? "animate-[ping_0.9s_ease-out_2]" : "hidden"}`} />
                    </span>
                )}
            </button>

            {isOpen && (
                <div
                    role="dialog"
                    aria-label="Powiadomienia"
                    className="fixed inset-x-3 top-full mt-1 sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96 rounded-2xl bg-surface-container border border-surface-container-high shadow-2xl z-50 overflow-hidden"
                >
                    <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-surface-container-high">
                        <p className="text-sm font-bold text-on-surface">
                            Powiadomienia
                            {unreadCount > 0 && <span className="ml-2 text-xs font-semibold text-on-surface-variant tabular-nums">{unreadCount} nowe</span>}
                        </p>
                        <div className="flex items-center">
                            {unreadCount > 0 && (
                                <button type="button" onClick={markAll} disabled={isPending} aria-label="Oznacz wszystkie jako przeczytane" className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-primary hover:bg-primary/10 cursor-pointer disabled:opacity-50 ${FOCUS}`}>
                                    <CheckCheck className="w-4 h-4" aria-hidden />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    setIsOpen(false);
                                    setIsSettingsOpen(true);
                                }}
                                aria-label="Ustawienia powiadomień"
                                className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high cursor-pointer ${FOCUS}`}
                            >
                                <Settings className="w-4 h-4" aria-hidden />
                            </button>
                        </div>
                    </div>

                    <div className="max-h-[min(60vh,calc(100dvh-14rem))] overflow-y-auto custom-scrollbar divide-y divide-surface-container-high/70">
                        {isLoading ? (
                            <div className="py-10 flex items-center justify-center gap-2 text-on-surface-variant text-xs">
                                <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden /> Wczytywanie…
                            </div>
                        ) : !notifications || notifications.length === 0 ? (
                            <p className="py-10 px-4 text-center text-xs text-on-surface-variant">Brak powiadomień – jesteś na bieżąco.</p>
                        ) : (
                            notifications.slice(0, 5).map((item) => <NotificationRow key={item.id} item={item} now={openedAt} compact onOpen={openItem} />)
                        )}
                    </div>

                    <Link
                        href="/profile/notifications"
                        onClick={() => setIsOpen(false)}
                        className={`min-h-11 flex items-center justify-center gap-1 border-t border-surface-container-high text-xs font-bold text-primary hover:bg-primary/10 ${FOCUS}`}
                    >
                        Wszystkie wiadomości <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                    </Link>
                </div>
            )}

            <NotificationSettingsModal key={String(isSettingsOpen)} isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
        </div>
    );
}
