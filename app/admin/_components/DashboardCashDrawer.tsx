"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Banknote, Lock } from "lucide-react";
import { Card } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import { CashDrawerModal } from "@/app/admin/calendar/_components/CashDrawerModal";
import { getFrontDeskCashDrawerAction, type FrontDeskCashDrawerStatus } from "@/app/admin/calendar/cash-drawer-actions";
import { CASH_SHIFT_STALE_HOURS, requestNavBadgesRefresh } from "@/lib/admin/nav-badges";

interface DashboardCashDrawerProps {
    initialStatus: FrontDeskCashDrawerStatus;
}

const warsawDateTime = new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
});
const formatDateTime = (iso: string) => warsawDateTime.format(new Date(iso));

function hoursOpen(sinceIso: string, now: number): number {
    return Math.max(0, (now - new Date(sinceIso).getTime()) / 3_600_000);
}

/**
 * Stan bieżącej zmiany kasowej (recepcja). Kwoty oczekiwane tylko z VIEW_FINANCES – pozostali liczą gotówkę bez podglądu kwoty oczekiwanej.
 */
export function DashboardCashDrawer({ initialStatus }: DashboardCashDrawerProps) {
    const [status, setStatus] = useState(initialStatus);
    const [isCloseOpen, setIsCloseOpen] = useState(false);
    const [referenceNow, setReferenceNow] = useState(() => Date.now());

    const openHours = hoursOpen(status.shiftStartedAt, referenceNow);
    const isStale = openHours > CASH_SHIFT_STALE_HOURS && status.cashPaymentsCount > 0;
    const warsawHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", hour: "2-digit", hour12: false }).format(referenceNow));
    const eveningReminder = !isStale && warsawHour >= 18 && status.cashPaymentsCount > 0;

    const handleModalClose = () => {
        setIsCloseOpen(false);
        requestNavBadgesRefresh();
        getFrontDeskCashDrawerAction()
            .then((next) => {
                setStatus(next);
                setReferenceNow(Date.now());
            })
            .catch(() => undefined);
    };

    return (
        <Card
            variant="default"
            padding="lg"
            className={`flex flex-col gap-4 min-w-0 ${isStale ? "border-warning/50" : ""}`}
        >
            <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-surface-container-high">
                    <Banknote className="w-4 h-4 text-primary" aria-hidden />
                </div>
                <div className="min-w-0">
                    <h2 className="text-xs font-headline font-bold uppercase tracking-wider text-on-surface">Kasetka</h2>
                    <p className="text-xs text-on-surface-variant truncate">
                        Zmiana otwarta {formatDateTime(status.shiftStartedAt)}
                    </p>
                </div>
            </div>

            <p className="text-xs text-on-surface-variant">
                Uzgodnienie gotówki w szufladzie z księgą transakcji. Nie zastępuje raportu dobowego kasy fiskalnej.
            </p>

            {eveningReminder && (
                <p className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg p-2.5 text-xs text-warning-fg" role="status">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                    Koniec dnia: policz gotówkę i zamknij kasę.
                </p>
            )}

            {isStale && (
                <p className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg p-2.5 text-xs text-warning-fg" role="status">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                    Zmiana trwa ponad {CASH_SHIFT_STALE_HOURS} h – zamknij kasę przed kolejnym dniem.
                </p>
            )}

            <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-surface-container-lowest/60 border border-surface-container-high p-3">
                    <dt className="text-xs text-on-surface-variant">Płatności gotówką</dt>
                    <dd className="mt-1 text-xl font-black font-headline tabular-nums text-on-surface">{status.cashPaymentsCount}</dd>
                </div>
                <div className="rounded-xl bg-surface-container-lowest/60 border border-surface-container-high p-3">
                    <dt className="text-xs text-on-surface-variant">
                        {status.canViewExpected ? "Oczekiwana gotówka" : "Kwota"}
                    </dt>
                    <dd className="mt-1 text-xl font-black font-headline tabular-nums text-on-surface">
                        {status.canViewExpected && status.expectedCash !== undefined ? (
                            formatPLN(status.expectedCash)
                        ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-on-surface-variant">
                                <Lock className="w-3.5 h-3.5" aria-hidden />
                                Kwota oczekiwana ukryta
                            </span>
                        )}
                    </dd>
                </div>
            </dl>
            {status.canViewExpected && status.cashCollected !== undefined && (
                <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div className="flex justify-between gap-2"><dt className="text-on-surface-variant">Gotówka w zmianie</dt><dd className="font-bold tabular-nums text-on-surface">{formatPLN(status.cashCollected)}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-on-surface-variant">Karta / BLIK</dt><dd className="font-bold tabular-nums text-on-surface">{formatPLN(status.cardCollected ?? 0)}</dd></div>
                </dl>
            )}

            {status.tipsByBarber.length > 0 && (
                <div className="space-y-1.5" data-testid="drawer-tips">
                    <p className="text-xs font-bold text-on-surface">Napiwki w tej zmianie</p>
                    <ul className="text-xs space-y-1">
                        {status.tipsByBarber.map((t) => (
                            <li key={t.barberId} className="flex justify-between gap-2">
                                <span className="text-on-surface-variant truncate">{t.barberName}</span>
                                <span className="tabular-nums text-on-surface">
                                    <strong>{formatPLN(t.total)}</strong>
                                    {t.cash > 0 && <span className="text-on-surface-variant"> · {formatPLN(t.cash)} gotówką do wypłaty</span>}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {status.lastClose && (
                <p className="text-xs text-on-surface-variant">
                    Ostatnie zamknięcie: {formatDateTime(status.lastClose.closedAt)} · {status.lastClose.closedByName}
                    {status.lastClose.difference !== undefined && status.lastClose.difference !== 0
                        ? ` · różnica ${formatPLN(status.lastClose.difference)}`
                        : ""}
                </p>
            )}

            <div className="flex flex-wrap gap-2 mt-auto">
                <button
                    type="button"
                    onClick={() => setIsCloseOpen(true)}
                    className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
                >
                    Zamknij kasę
                </button>
                {status.canViewExpected && (
                    <Link
                        href="/admin/reports"
                        className="min-h-11 inline-flex items-center justify-center px-4 rounded-xl border border-surface-container-high bg-surface-container-high text-xs font-bold text-on-surface hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        Historia
                    </Link>
                )}
            </div>

            {isCloseOpen && <CashDrawerModal isOpen onClose={handleModalClose} />}
        </Card>
    );
}
