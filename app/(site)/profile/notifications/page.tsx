import Link from "next/link";
import { Bell, MessagesSquare } from "lucide-react";
import { getUserNotifications } from "./actions";
import { getMyTicketsAction } from "./ticket-actions";
import NotificationsClient from "./_components/NotificationsClient";
import { TicketsPanel } from "./_components/TicketsPanel";

export const dynamic = "force-dynamic";

export const metadata = { title: "Wiadomości" };

type Tab = "powiadomienia" | "zgloszenia";

/**
 * „Wiadomości”: powiadomienia salonu i „Moje zgłoszenia” (wątki z formularza kontaktowego —
 * podgląd odpowiedzi, dopisanie wiadomości, zamknięcie sprawy).
 */
export default async function MessagesPage(props: { searchParams: Promise<{ tab?: string; id?: string }> }) {
    const sp = await props.searchParams;
    const tab: Tab = sp.tab === "zgloszenia" ? "zgloszenia" : "powiadomienia";
    const [{ notifications, unreadCount }, tickets] = await Promise.all([getUserNotifications(), getMyTicketsAction()]);
    const unreadTickets = tickets.filter((t) => t.unread).length;

    const tabs: { id: Tab; label: string; href: string; icon: typeof Bell; badge: number }[] = [
        { id: "powiadomienia", label: "Powiadomienia", href: "/profile/notifications", icon: Bell, badge: unreadCount },
        { id: "zgloszenia", label: "Moje zgłoszenia", href: "/profile/notifications?tab=zgloszenia", icon: MessagesSquare, badge: unreadTickets },
    ];

    return (
        <div className="w-full space-y-6">
            <header className="space-y-4">
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-on-surface">Wiadomości</h1>
                <nav aria-label="Wiadomości" className="flex flex-wrap gap-2">
                    {tabs.map((t) => (
                        <Link
                            key={t.id}
                            href={t.href}
                            aria-current={tab === t.id ? "page" : undefined}
                            className={`min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                tab === t.id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant hover:text-on-surface"
                            }`}
                        >
                            <t.icon className="w-4 h-4" aria-hidden />
                            {t.label}
                            {t.badge > 0 && (
                                <span className={`min-w-5 h-5 px-1.5 rounded-full text-xs font-black inline-flex items-center justify-center ${tab === t.id ? "bg-on-primary text-primary" : "bg-primary text-on-primary"}`}>
                                    {t.badge}
                                    <span className="sr-only"> nieprzeczytane</span>
                                </span>
                            )}
                        </Link>
                    ))}
                </nav>
            </header>

            {tab === "zgloszenia" ? (
                <TicketsPanel initialTickets={tickets} initialOpenId={sp.id ?? null} />
            ) : (
                <NotificationsClient initialNotifications={notifications} initialUnreadCount={unreadCount} />
            )}
        </div>
    );
}
