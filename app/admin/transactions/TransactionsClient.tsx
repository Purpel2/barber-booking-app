"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CornerDownRight, Download, Eye, Receipt, RotateCcw, User } from "lucide-react";
import { PageHeader, Modal } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { DataGrid } from "@/app/admin/_kit/DataGrid";
import type { DataGridColumn, DataGridFilterChip } from "@/app/admin/_kit/DataGrid/types";
import { useViewerCan } from "@/app/admin/_components/AdminViewerProvider";
import { downloadCsvRows } from "@/lib/admin/csv-exporter";
import type { LedgerEntry, LedgerPage } from "./actions";
import { exportLedgerCsvAction, refundTransaction } from "./actions";

type PosMethod = "CASH" | "CARD" | "BLIK";

const METHOD_LABEL: Record<string, string> = { CASH: "Gotówka", CARD: "Karta", BLIK: "BLIK", ONLINE: "Online" };
const TYPE_LABEL: Record<string, string> = { APPOINTMENT: "Wizyta", PRODUCT_SALE: "Dopłata (archiwum)", MEMBERSHIP: "Klub VIP", REFUND: "Zwrot", TIP: "Napiwek" };
const STATUS_META: Record<LedgerEntry["status"], { label: string; cls: string }> = {
    COMPLETED: { label: "Opłacona", cls: "bg-success-bg text-success-fg border-success-border" },
    PARTIALLY_REFUNDED: { label: "Częściowo zwrócona", cls: "bg-warning-bg text-warning-fg border-warning-border" },
    REFUNDED: { label: "Zwrócona", cls: "bg-danger-bg text-danger-fg border-danger-border" },
    REFUND: { label: "Zwrot", cls: "bg-danger-bg text-danger-fg border-danger-border" },
};

const TZ = "Europe/Warsaw";
const dateTimeFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });

function paymentSummary(tx: LedgerEntry): string {
    if (tx.paymentMethod === "ONLINE") return METHOD_LABEL.ONLINE;
    if (tx.payments.length > 1) return tx.payments.map((p) => `${METHOD_LABEL[p.method] ?? p.method} ${formatPLN(Math.abs(p.amount))}`).join(" + ");
    return METHOD_LABEL[tx.paymentType ?? tx.payments[0]?.method ?? ""] ?? "—";
}

const PRESETS: [string, string][] = [
    ["today", "Dzisiaj"],
    ["yesterday", "Wczoraj"],
    ["week", "Ten tydzień"],
    ["month", "Ten miesiąc"],
    ["last30", "30 dni"],
];

/**
 * Rejestr transakcji — księga operacyjna salonu (nie dokument fiskalny).
 * Paginacja, zakres dat (doba Europe/Warsaw) i filtry po stronie serwera; zwroty zgrupowane pod sprzedażą.
 */
export default function TransactionsClient({ ledger }: { ledger: LedgerPage }) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const canExport = useViewerCan("EXPORT_DATA");
    const canRefund = useViewerCan("ISSUE_REFUNDS");

    const [viewing, setViewing] = useState<LedgerEntry | null>(null);
    const [refunding, setRefunding] = useState<LedgerEntry | null>(null);
    const [refundReason, setRefundReason] = useState("");
    const [refundAmount, setRefundAmount] = useState("");
    const [refundMethod, setRefundMethod] = useState<PosMethod>("CASH");
    const [customFrom, setCustomFrom] = useState(ledger.range.fromKey);
    const [customTo, setCustomTo] = useState(ledger.range.toKey);
    const [isPending, startTransition] = useTransition();

    const setParams = (updates: Record<string, string | null>) => {
        const next = new URLSearchParams(Array.from(searchParams.entries()));
        for (const [k, v] of Object.entries(updates)) {
            if (v === null || v === "") next.delete(k);
            else next.set(k, v);
        }
        next.delete("page");
        router.push(`${pathname}?${next.toString()}`);
    };
    const typeParam = searchParams.get("type") ?? "";
    const methodParam = searchParams.get("method") ?? "";

    const openRefund = (tx: LedgerEntry) => {
        setRefunding(tx);
        setRefundReason("");
        setRefundAmount(tx.refundableAmount.toFixed(2));
        const dominant = [...tx.payments].sort((a, b) => b.amount - a.amount)[0]?.method;
        setRefundMethod((tx.paymentType ?? dominant ?? "CASH") as PosMethod);
    };

    const confirmRefund = () => {
        if (!refunding) return;
        const amount = Number(refundAmount.replace(",", "."));
        if (!Number.isFinite(amount) || amount <= 0 || amount > refunding.refundableAmount + 0.005) {
            notify.error(`Podaj kwotę zwrotu od 0,01 do ${formatPLN(refunding.refundableAmount)}.`);
            return;
        }
        startTransition(async () => {
            const res = await refundTransaction(refunding.id, refundReason.trim() || undefined, {
                amount,
                method: refunding.paymentMethod === "ONLINE" ? undefined : refundMethod,
            });
            if (res.error) return void notify.error(res.error);
            notify.success(res.message || "Zwrot zarejestrowany.");
            setRefunding(null);
            router.refresh();
        });
    };

    const exportCsv = () =>
        startTransition(async () => {
            const res = await exportLedgerCsvAction({
                preset: ledger.range.preset,
                from: ledger.range.fromKey,
                to: ledger.range.toKey,
                type: typeParam || null,
                method: methodParam || null,
                search: searchParams.get("search"),
            });
            if (res.error || !res.rows || !res.headers) return void notify.error(res.error ?? "Eksport nie powiódł się.");
            downloadCsvRows(res.filename!, res.headers, res.rows);
        });

    const chips: DataGridFilterChip[] = [
        ...[["", "Wszystkie typy"], ["APPOINTMENT", "Wizyty"], ["MEMBERSHIP", "Klub VIP"], ["REFUND", "Zwroty"]].map(([id, label]) => ({
            id: `type-${id || "all"}`,
            label,
            active: typeParam === id,
            onClick: () => setParams({ type: id || null }),
        })),
        ...[["CASH", "Gotówka"], ["CARD", "Karta"], ["BLIK", "BLIK"], ["ONLINE", "Online"]].map(([id, label]) => ({
            id: `method-${id}`,
            label,
            active: methodParam === id,
            onClick: () => setParams({ method: methodParam === id ? null : id }),
        })),
    ];

    const columns: DataGridColumn<LedgerEntry>[] = [
        {
            id: "number",
            header: "Dokument",
            cell: (tx) => (
                <div className="min-w-0">
                    <div className="tabular-nums text-xs font-bold text-on-surface">{tx.number}</div>
                    <div className="text-xs text-on-surface-variant">{dateTimeFmt.format(new Date(tx.createdAt))}</div>
                    {tx.refundOf && <div className="text-xs text-danger-fg">Zwrot do {tx.refundOf.number}</div>}
                    {tx.refunds.map((r) => (
                        <div key={r.id} className="mt-1 flex items-center gap-1 text-xs text-danger-fg">
                            <CornerDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden />
                            <span className="tabular-nums">{r.number}</span>
                            <span className="text-on-surface-variant">· {dateTimeFmt.format(new Date(r.createdAt))}</span>
                        </div>
                    ))}
                </div>
            ),
            csvAccessor: (tx) => tx.number,
        },
        {
            id: "type",
            header: "Typ",
            cell: (tx) => <span className="text-xs font-semibold text-on-surface">{TYPE_LABEL[tx.type] ?? tx.type}</span>,
            csvAccessor: (tx) => TYPE_LABEL[tx.type] ?? tx.type,
        },
        {
            id: "client",
            header: "Klient / wizyta",
            priority: "md",
            cell: (tx) => (
                <div className="flex flex-col gap-0.5 text-xs" onClick={(e) => e.stopPropagation()}>
                    {tx.user ? (
                        <Link href={`/admin/users/${tx.user.id}`} className="inline-flex items-center gap-1 text-on-surface hover:text-primary hover:underline min-h-6">
                            <User className="w-3.5 h-3.5" aria-hidden /> {tx.user.fullName}
                        </Link>
                    ) : (
                        <span className="text-on-surface-variant">Klient anonimowy</span>
                    )}
                    {tx.reservationId && tx.reservationDayKey && (
                        <Link href={`/admin/calendar?date=${tx.reservationDayKey}`} className="inline-flex items-center gap-1 text-primary hover:underline min-h-6">
                            <CalendarDays className="w-3.5 h-3.5" aria-hidden /> Wizyta {dayFmt.format(new Date(`${tx.reservationDayKey}T12:00:00Z`))}
                        </Link>
                    )}
                </div>
            ),
            csvAccessor: (tx) => tx.user?.fullName ?? "",
        },
        {
            id: "payment",
            header: "Płatność",
            priority: "lg",
            cell: (tx) => <span className="text-xs text-on-surface-variant">{paymentSummary(tx)}</span>,
            csvAccessor: (tx) => paymentSummary(tx),
        },
        {
            id: "status",
            header: "Status",
            priority: "md",
            cell: (tx) => <span className={`px-2 py-0.5 rounded-xl border text-xs font-bold whitespace-nowrap ${STATUS_META[tx.status].cls}`}>{STATUS_META[tx.status].label}</span>,
            csvAccessor: (tx) => STATUS_META[tx.status].label,
        },
        {
            id: "amount",
            header: "Kwota",
            className: "text-right",
            headerClassName: "text-right",
            cell: (tx) => (
                <div className="text-right">
                    <div className={`text-sm font-bold ${tx.totalAmount < 0 ? "text-danger-fg" : "text-on-surface"}`}>{formatPLN(tx.totalAmount)}</div>
                    {tx.refunds.map((r) => (
                        <div key={r.id} className="text-xs font-semibold text-danger-fg">{formatPLN(r.amount)}</div>
                    ))}
                    {tx.refunds.length > 0 && <div className="text-xs text-on-surface-variant">netto {formatPLN(tx.totalAmount - tx.refundedAmount)}</div>}
                </div>
            ),
            csvAccessor: (tx) => tx.totalAmount,
        },
    ];

    const rowActions = (tx: LedgerEntry) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setViewing(tx)} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer" aria-label={`Szczegóły ${tx.number}`}>
                <Eye className="w-4 h-4" aria-hidden />
            </button>
            {canRefund && tx.refundableAmount > 0 && (
                <button type="button" onClick={() => openRefund(tx)} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-surface-container-high text-on-surface-variant hover:text-danger-fg hover:border-danger-border cursor-pointer" aria-label={`Zwrot do ${tx.number}`}>
                    <RotateCcw className="w-4 h-4" aria-hidden />
                </button>
            )}
        </div>
    );

    const s = ledger.summary;
    const field = "min-h-11 bg-surface-input border border-surface-container-high rounded-xl px-2 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Rejestr transakcji"
                subtitle="Wszystkie wpłaty i zwroty salonu"
                actions={
                    canExport ? (
                        <button type="button" onClick={exportCsv} disabled={isPending} className="min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                            <Download className="w-4 h-4" aria-hidden /> Eksport okresu (CSV)
                        </button>
                    ) : undefined
                }
            />

            <section aria-label="Zakres dat" className="flex flex-wrap items-end gap-2">
                <div className="flex gap-2 overflow-x-auto pb-1 max-w-full">
                    {PRESETS.map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={ledger.range.preset === id}
                            onClick={() => setParams({ preset: id, from: null, to: null })}
                            className={`min-h-11 px-3 rounded-xl text-xs font-bold whitespace-nowrap border cursor-pointer ${ledger.range.preset === id ? "bg-primary text-on-primary border-primary" : "bg-surface-container border-surface-container-high text-on-surface-variant"
                                }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs text-on-surface-variant flex flex-col gap-1">
                        Od
                        <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className={field} />
                    </label>
                    <label className="text-xs text-on-surface-variant flex flex-col gap-1">
                        Do
                        <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className={field} />
                    </label>
                    <button type="button" onClick={() => setParams({ preset: "custom", from: customFrom, to: customTo })} className="min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface cursor-pointer">
                        Pokaż
                    </button>
                </div>
            </section>

            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Podsumowanie zakresu">
                {[
                    ["Sprzedaż", formatPLN(s.gross), `${s.count} transakcji`],
                    ["Zwroty", formatPLN(s.refunds), "korekty w zakresie"],
                    ["Netto", formatPLN(s.net), s.tips > 0 ? `w tym napiwki ${formatPLN(s.tips)}` : "po zwrotach"],
                    ["Wpływy", `${formatPLN(s.cash)} gotówka`, `${formatPLN(s.card)} karta · ${formatPLN(s.blik)} BLIK`],
                ].map(([label, value, hint]) => (
                    <div key={label} className="rounded-2xl border border-surface-container-high bg-surface-container p-4 min-w-0">
                        <p className="text-xs text-on-surface-variant">{label}</p>
                        <p className="text-base font-bold text-on-surface truncate">{value}</p>
                        <p className="text-xs text-on-surface-variant truncate">{hint}</p>
                    </div>
                ))}
            </section>

            <DataGrid<LedgerEntry>
                data={ledger.entries}
                columns={columns}
                totalCount={ledger.total}
                pageSize={ledger.pageSize}
                pageIndex={ledger.page}
                manualPagination
                manualSearch
                disableExport
                searchPlaceholder="Numer, klient, notatka…"
                filterChips={chips}
                rowActions={rowActions}
                onRowClick={setViewing}
                emptyStateMessage="Brak transakcji w wybranym zakresie."
                emptyStateDescription="Zmień zakres dat lub filtry."
            />

            <Modal
                isOpen={Boolean(viewing)}
                onClose={() => setViewing(null)}
                title={viewing ? `Transakcja ${viewing.number}` : ""}
                icon={<Receipt className="w-5 h-5 text-primary" />}
                size="md"
                footer={
                    <div className="flex items-center justify-between w-full gap-2">
                        {viewing && canRefund && viewing.refundableAmount > 0 ? (
                            <button
                                type="button"
                                onClick={() => {
                                    const tx = viewing;
                                    setViewing(null);
                                    openRefund(tx);
                                }}
                                className="min-h-11 px-3 rounded-xl text-xs font-bold bg-danger-bg text-danger-fg border border-danger-border inline-flex items-center gap-1.5 cursor-pointer"
                            >
                                <RotateCcw className="w-4 h-4" aria-hidden /> Zwrot
                            </button>
                        ) : (
                            <span />
                        )}
                        <button type="button" onClick={() => setViewing(null)} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">
                            Zamknij
                        </button>
                    </div>
                }
            >
                {viewing && (
                    <div className="space-y-3 text-xs">
                        <dl className="rounded-xl border border-surface-container-high bg-surface-container-low p-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                            <dt className="text-on-surface-variant">Data</dt>
                            <dd className="text-on-surface text-right">{dateTimeFmt.format(new Date(viewing.createdAt))}</dd>
                            <dt className="text-on-surface-variant">Typ</dt>
                            <dd className="text-on-surface text-right">{TYPE_LABEL[viewing.type] ?? viewing.type}</dd>
                            <dt className="text-on-surface-variant">Klient</dt>
                            <dd className="text-right">
                                {viewing.user ? (
                                    <Link href={`/admin/users/${viewing.user.id}`} className="text-primary hover:underline">{viewing.user.fullName}</Link>
                                ) : (
                                    <span className="text-on-surface">Anonimowy</span>
                                )}
                            </dd>
                            {viewing.reservationDayKey && (
                                <>
                                    <dt className="text-on-surface-variant">Wizyta</dt>
                                    <dd className="text-right">
                                        <Link href={`/admin/calendar?date=${viewing.reservationDayKey}`} className="text-primary hover:underline">Otwórz w kalendarzu</Link>
                                    </dd>
                                </>
                            )}
                            <dt className="text-on-surface-variant">Płatność</dt>
                            <dd className="text-on-surface text-right">{paymentSummary(viewing)}</dd>
                            <dt className="text-on-surface-variant">Status</dt>
                            <dd className="text-on-surface text-right">{STATUS_META[viewing.status].label}</dd>
                            {viewing.notes && (
                                <>
                                    <dt className="text-on-surface-variant">Notatka</dt>
                                    <dd className="text-on-surface text-right wrap-break-word">{viewing.notes}</dd>
                                </>
                            )}
                        </dl>
                        {viewing.items.length > 0 && (
                            <ul className="divide-y divide-surface-container-high rounded-xl border border-surface-container-high">
                                {viewing.items.map((i) => (
                                    <li key={i.id} className="p-3 flex justify-between gap-2">
                                        <span className="min-w-0">
                                            <span className="font-semibold text-on-surface block truncate">{i.name}</span>
                                            <span className="text-on-surface-variant">{i.quantity} × {formatPLN(i.unitPrice)}</span>
                                        </span>
                                        <span className="font-bold text-on-surface shrink-0">{formatPLN(i.totalPrice)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {viewing.refunds.length > 0 && (
                            <ul className="rounded-xl border border-danger-border bg-danger-bg p-3 space-y-1">
                                {viewing.refunds.map((r) => (
                                    <li key={r.id} className="flex justify-between gap-2 text-danger-fg">
                                        <span className="tabular-nums">{r.number} · {dateTimeFmt.format(new Date(r.createdAt))}</span>
                                        <span className="font-bold">{formatPLN(r.amount)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="space-y-1 pt-2 border-t border-surface-container-high">
                            {viewing.discountAmount > 0 && <div className="flex justify-between text-on-surface-variant"><span>Rabat</span><span>−{formatPLN(viewing.discountAmount)}</span></div>}
                            {viewing.tipAmount > 0 && <div className="flex justify-between text-on-surface-variant"><span>Napiwek</span><span>{formatPLN(viewing.tipAmount)}</span></div>}
                            <div className="flex justify-between text-sm font-bold text-on-surface"><span>Kwota</span><span>{formatPLN(viewing.totalAmount)}</span></div>
                        </div>
                    </div>
                )}
            </Modal>

            <Modal
                isOpen={Boolean(refunding)}
                onClose={() => setRefunding(null)}
                title="Zwrot środków"
                size="md"
                accentBorder="danger"
                footer={
                    <div className="flex justify-end gap-2 w-full">
                        <button type="button" onClick={() => setRefunding(null)} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">Anuluj</button>
                        <button type="button" onClick={confirmRefund} disabled={isPending} className="min-h-11 px-4 rounded-xl bg-danger text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50">
                            {isPending ? "Realizacja…" : "Zatwierdź zwrot"}
                        </button>
                    </div>
                }
            >
                {refunding && (
                    <div className="space-y-3 text-xs">
                        <p className="rounded-xl border border-surface-container-high bg-surface-container-low p-3 text-on-surface-variant">
                            <span className="tabular-nums font-bold text-on-surface">{refunding.number}</span> · {refunding.user?.fullName ?? "Klient anonimowy"} · do zwrotu {formatPLN(refunding.refundableAmount)} · {paymentSummary(refunding)}
                        </p>
                        <p className="text-on-surface-variant">Zwrot to osobny, ujemny wpis z dzisiejszą datą. Transakcja pierwotna i raport z dnia sprzedaży pozostają bez zmian.</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="flex flex-col gap-1 text-on-surface-variant">
                                Kwota zwrotu (zł)
                                <input type="text" inputMode="decimal" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value.replace(/[^\d.,]/g, ""))} className={`${field} tabular-nums text-sm`} />
                            </label>
                            {refunding.paymentMethod === "ONLINE" ? (
                                <p className="flex flex-col gap-1 text-on-surface-variant">Forma zwrotu<span className="min-h-11 flex items-center text-on-surface">Stripe — na kartę klienta</span></p>
                            ) : (
                                <label className="flex flex-col gap-1 text-on-surface-variant">
                                    Forma zwrotu
                                    <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as PosMethod)} className={field}>
                                        <option value="CASH">Gotówka (z kasetki)</option>
                                        <option value="CARD">Karta (terminal)</option>
                                        <option value="BLIK">BLIK</option>
                                    </select>
                                </label>
                            )}
                        </div>
                        <label className="flex flex-col gap-1 text-on-surface-variant">
                            Powód (opcjonalnie)
                            <input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="np. reklamacja" className={field} />
                        </label>
                    </div>
                )}
            </Modal>
        </div>
    );
}
