"use client";

import { useState, useTransition } from "react";
import { Download, Loader2, RefreshCw, Search } from "lucide-react";
import { DataGrid, type DataGridColumn } from "@/app/admin/_kit/DataGrid";
import { PageHeader } from "@/app/admin/_kit/ui";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { useViewerCan } from "@/app/admin/_components/AdminViewerProvider";
import { downloadCsvRows } from "@/lib/admin/csv-exporter";
import { PAYMENT_STATUSES, RESERVATION_STATUSES, type ResolvedReservationsFilter } from "@/lib/admin/reservations-filter";
import { formatPLN } from "@/lib/format";
import { Avatar } from "@/lib/ui/Avatar";
import { ServiceCategoryIcon } from "@/lib/ui/service-category";
import { PaymentBadge } from "@/lib/ui/PaymentBadge";
import { notify } from "@/lib/ui/notify";
import { RESERVATION_STATUS_BADGE } from "@/lib/ui/status-tones";
import { listReservationsAction, type ReservationRow, type ReservationsPage } from "./actions";
import { exportReservationsCsvAction } from "./export-actions";
import { ReservationDetailSheet } from "./_components/ReservationDetailSheet";

const PAGE = 100;
const PAYMENT_BADGE: Record<string, { label: string; tone: "warning" | "success" | "danger" | "muted" }> = {
    PENDING: { label: "Oczekuje", tone: "warning" },
    PAID: { label: "Opłacona", tone: "success" },
    FAILED: { label: "Nieudana", tone: "danger" },
    REFUNDED: { label: "Zwrócona", tone: "muted" },
};
const dt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const field = "min-h-11 bg-surface-input border border-surface-container-high rounded-xl px-3 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary";
const btn = "min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

/** Rejestr rezerwacji: tabela z filtrami, doładowaniem kolejnych stron, szczegółami wizyty i eksportem CSV. */
export function ReservationsClient({ initial, barbers }: { initial: ReservationsPage; barbers: { id: string; name: string }[] }) {
    const canExport = useViewerCan("EXPORT_DATA");
    const [rows, setRows] = useState(initial.rows);
    const [total, setTotal] = useState(initial.totalCount);
    const [filter, setFilter] = useState<ResolvedReservationsFilter>(initial.filter);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();
    const [isExporting, startExport] = useTransition();

    const load = (next: ResolvedReservationsFilter, append = false) => {
        setFilter(next);
        startTransition(async () => {
            const res = await listReservationsAction({ ...next, offset: append ? rows.length : 0, limit: PAGE });
            setRows(append ? [...rows, ...res.rows] : res.rows);
            setTotal(res.totalCount);
        });
    };
    const set = (patch: Partial<ResolvedReservationsFilter>) => load({ ...filter, ...patch });

    const exportCsv = () =>
        startExport(async () => {
            const res = await exportReservationsCsvAction(filter);
            if (res.error || !res.headers || !res.rows) {
                notify.error(res.error ?? "Eksport nie powiódł się.");
                return;
            }
            downloadCsvRows(res.filename!, res.headers, res.rows);
            notify.success(res.truncated ? `Wyeksportowano pierwsze ${res.rows.length} rezerwacji. Zawęź zakres, aby pobrać resztę.` : `Wyeksportowano ${res.rows.length} rezerwacji.`);
        });

    const columns: DataGridColumn<ReservationRow>[] = [
        { id: "startTime", header: "Termin", cell: (r) => <span className="text-xs whitespace-nowrap tabular-nums text-on-surface">{dt.format(new Date(r.startTime))}</span> },
        {
            id: "client",
            header: "Klient",
            cell: (r) => (
                <div className="flex items-center gap-2.5 min-w-0">
                    <span className="relative shrink-0">
                        <Avatar seed={r.clientId} src={r.clientAvatarUrl} name={r.clientName} size="sm" />
                        <span className="md:hidden absolute -bottom-1 -right-1 rounded-full ring-2 ring-surface-container">
                            <Avatar seed={r.barberId} src={r.barberImageUrl} name={r.barberName} size="xs" shape="circle" />
                        </span>
                    </span>
                    <div className="min-w-0">
                        <span className="block text-xs font-semibold text-on-surface truncate">{r.clientName}</span>
                        {r.clientPhone && <span className="block text-xs text-on-surface-variant tabular-nums">{r.clientPhone}</span>}
                        <span className="md:hidden block text-xs text-on-surface-variant truncate">{r.barberName}</span>
                    </div>
                </div>
            ),
        },
        {
            id: "barber",
            header: "Barber",
            priority: "md",
            cell: (r) => (
                <div className="flex items-center gap-2 min-w-0">
                    <Avatar seed={r.barberId} src={r.barberImageUrl} name={r.barberName} size="xs" shape="circle" />
                    <span className="text-xs text-on-surface truncate">{r.barberName}</span>
                </div>
            ),
        },
        {
            id: "services",
            header: "Usługi",
            priority: "lg",
            cell: (r) => (
                <div className="flex items-start gap-1.5 min-w-0" data-testid="reservation-services">
                    {r.serviceCategories.length > 0 && (
                        <span className="flex items-center gap-0.5 shrink-0 pt-0.5 text-primary">
                            {r.serviceCategories.map((c) => (
                                <ServiceCategoryIcon key={c} category={c} labelled />
                            ))}
                        </span>
                    )}
                    <span className="text-xs text-on-surface-variant line-clamp-2">{r.services}</span>
                </div>
            ),
        },
        {
            id: "status",
            header: "Status",
            cell: (r) => {
                const b = RESERVATION_STATUS_BADGE[r.status];
                return <StatusBadge tone={b?.tone ?? "neutral"}>{b?.label ?? r.status}</StatusBadge>;
            },
        },
        {
            id: "payment",
            header: "Płatność",
            priority: "md",
            cell: (r) => <PaymentBadge method={r.paymentMethod} status={r.paymentStatus} />,
        },
        { id: "total", header: "Kwota", priority: "lg", cell: (r) => <span className="text-xs font-semibold tabular-nums text-on-surface whitespace-nowrap">{formatPLN(r.totalPrice)}</span> },
    ];

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Rezerwacje"
                subtitle={`${total} w wybranym zakresie`}
                actions={
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => load(filter)} disabled={isPending} className={btn}>
                            <RefreshCw className={`w-4 h-4 ${isPending ? "animate-spin" : ""}`} aria-hidden /> Odśwież
                        </button>
                        {canExport && (
                            <button type="button" onClick={exportCsv} disabled={isExporting || total === 0} className={btn}>
                                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />} Eksport CSV
                            </button>
                        )}
                    </div>
                }
            />

            <section aria-label="Filtry" className="rounded-2xl border border-surface-container-high bg-surface-container p-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-2">
                <form
                    className="relative sm:col-span-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        load(filter);
                    }}
                >
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" aria-hidden />
                    <input value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} placeholder="Klient, e-mail, telefon, nr rezerwacji" aria-label="Szukaj rezerwacji" className={`${field} w-full pl-9`} />
                </form>
                <select aria-label="Status wizyty" value={filter.status} onChange={(e) => set({ status: e.target.value as ResolvedReservationsFilter["status"] })} className={field}>
                    <option value="ALL">Wszystkie statusy</option>
                    {RESERVATION_STATUSES.map((s) => (
                        <option key={s} value={s}>{RESERVATION_STATUS_BADGE[s]?.label ?? s}</option>
                    ))}
                </select>
                <select aria-label="Status płatności" value={filter.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value as ResolvedReservationsFilter["paymentStatus"] })} className={field}>
                    <option value="ALL">Każda płatność</option>
                    {PAYMENT_STATUSES.map((s) => (
                        <option key={s} value={s}>{PAYMENT_BADGE[s].label}</option>
                    ))}
                </select>
                <select aria-label="Barber" value={filter.barberId} onChange={(e) => set({ barberId: e.target.value })} className={field}>
                    <option value="ALL">Wszyscy barberzy</option>
                    {barbers.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                </select>
                <div className="flex gap-2 sm:col-span-2 xl:col-span-1">
                    <input type="date" aria-label="Od dnia" value={filter.from} onChange={(e) => e.target.value && set({ from: e.target.value })} className={`${field} flex-1 min-w-0 px-2`} />
                    <input type="date" aria-label="Do dnia" value={filter.to} onChange={(e) => e.target.value && set({ to: e.target.value })} className={`${field} flex-1 min-w-0 px-2`} />
                </div>
            </section>

            <DataGrid<ReservationRow>
                columns={columns}
                data={rows}
                totalCount={rows.length}
                pageSize={25}
                disableExport
                onRowClick={(row) => setSelectedId(row.id)}
                emptyStateMessage="Brak rezerwacji dla wybranych filtrów."
            />
            {rows.length < total && (
                <button type="button" onClick={() => load(filter, true)} disabled={isPending} className={`${btn} self-center`}>
                    {isPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Wczytaj kolejne ({rows.length} z {total})
                </button>
            )}

            <ReservationDetailSheet reservationId={selectedId} onClose={() => setSelectedId(null)} onChanged={() => load(filter)} />
        </div>
    );
}
