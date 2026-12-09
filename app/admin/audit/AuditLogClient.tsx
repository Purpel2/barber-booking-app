"use client";

import { AUDIT_CATEGORIES, AUDIT_CATEGORY_LABEL, auditCategoryOf } from "@/lib/admin/audit-categories";
import { useState, useTransition } from "react";
import Link from "next/link";
import {
    ExternalLink,
    Loader2,
    RefreshCw,
    Search,
} from "lucide-react";
import { DataGrid, type DataGridColumn } from "@/app/admin/_kit/DataGrid";
import { DetailDrawer, type DrawerTab } from "@/app/admin/_kit/DetailDrawer";
import { PageHeader } from "@/app/admin/_kit/ui";
import { Avatar } from "@/lib/ui/Avatar";
import { AUDIT_ACTION_OPTIONS, auditActionLabel, auditActionTone, auditEntityHref, auditEntityLabel } from "@/lib/admin/audit-labels";
import type { AuditLogItem, GetAuditLogsParams } from "./actions";
import { getAdminAuditLogs } from "./actions";

const dt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const TONE: Record<ReturnType<typeof auditActionTone>, string> = {
    danger: "bg-danger-bg text-danger-fg border-danger-border",
    warning: "bg-warning-bg text-warning-fg border-warning-border",
    success: "bg-success-bg text-success-fg border-success-border",
    neutral: "bg-surface-container-high text-on-surface border-surface-container-high",
};
const ENTITIES = ["User", "Reservation", "Transaction", "Service", "Promotion", "Barber", "MembershipPlan", "UserSubscription", "SalonSettings", "Review", "ContactInquiry", "NotificationCampaign", "TimeSlotBlock", "TimeOffRequest", "CashShiftClose"];
const PAGE = 100;

function EntityLink({ entity, entityId, entityLabel }: { entity: string; entityId?: string | null; entityLabel?: string | null }) {
    const href = auditEntityHref(entity, entityId);
    const label = entityLabel || `${auditEntityLabel(entity)}${entityId ? ` #${entityId.slice(-8)}` : ""}`;
    if (!href) return <span className="text-on-surface-variant">{label}</span>;
    return (
        <Link href={href} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-primary hover:underline min-h-6" title={entityId ?? undefined}>
            {label} <ExternalLink className="w-3 h-3" aria-hidden />
        </Link>
    );
}

/** Dziennik zdarzeń: czytelne opisy, filtry kto / co / kiedy, linki do obiektów. */
export function AuditLogClient({
    initialLogs,
    totalCount: initialTotal,
    actors,
}: {
    initialLogs: AuditLogItem[];
    totalCount: number;
    actors: { id: string; fullName: string; role: string }[];
}) {
    const [logs, setLogs] = useState(initialLogs);
    const [total, setTotal] = useState(initialTotal);
    const [selected, setSelected] = useState<AuditLogItem | null>(null);
    const [filters, setFilters] = useState<GetAuditLogsParams>({ category: "ALL", action: "ALL", entity: "ALL", actorId: "ALL", search: "", from: "", to: "" });
    const [isPending, startTransition] = useTransition();

    const load = (next: GetAuditLogsParams, append = false) => {
        setFilters(next);
        startTransition(async () => {
            const res = await getAdminAuditLogs({ ...next, limit: PAGE, offset: append ? logs.length : 0 });
            setLogs(append ? [...logs, ...res.logs] : res.logs);
            setTotal(res.totalCount);
        });
    };
    const set = (patch: Partial<GetAuditLogsParams>) => load({ ...filters, ...patch });

    const columns: DataGridColumn<AuditLogItem>[] = [
        { id: "createdAt", header: "Kiedy", accessorKey: "createdAt", sortable: true, cell: (r) => <span className="text-xs text-on-surface-variant whitespace-nowrap">{dt.format(new Date(r.createdAt))}</span>, csvAccessor: (r) => dt.format(new Date(r.createdAt)) },
        {
            id: "user",
            header: "Kto",
            cell: (r) =>
                r.user ? (
                    <div className="flex items-center gap-2 min-w-0">
                        <Avatar seed={r.user.id} src={r.user.avatarUrl} name={r.user.fullName} size="sm" />
                        <span className="text-xs font-semibold text-on-surface truncate">{r.user.fullName}</span>
                    </div>
                ) : (
                    <span className="text-xs text-on-surface-variant">System</span>
                ),
            csvAccessor: (r) => r.user?.fullName ?? "System",
        },
        {
            id: "action",
            header: "Co",
            cell: (r) => (
                <div className="min-w-0">
                    <span className="block text-xs text-on-surface-variant">{AUDIT_CATEGORY_LABEL[auditCategoryOf(r.action)]}</span>
                    <span className={`inline-block px-2 py-0.5 rounded-xl border text-xs font-bold ${TONE[auditActionTone(r.action)]}`}>{auditActionLabel(r.action)}</span>
                    {r.reason && <span className="block text-xs text-on-surface-variant truncate max-w-xs">{r.reason}</span>}
                </div>
            ),
            csvAccessor: (r) => `${AUDIT_CATEGORY_LABEL[auditCategoryOf(r.action)]}: ${auditActionLabel(r.action)}`,
        },
        { id: "entity", header: "Obiekt", priority: "md", cell: (r) => <span className="text-xs"><EntityLink entity={r.entity} entityId={r.entityId} entityLabel={r.entityLabel} /></span>, csvAccessor: (r) => r.entityLabel ?? `${auditEntityLabel(r.entity)} ${r.entityId ?? ""}` },
    ];

    const drawerTabs: DrawerTab[] = selected
        ? [
              {
                  id: "overview",
                  label: "Szczegóły",
                  content: (
                      <div className="space-y-4 text-xs">
                          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-surface-container-high bg-surface-container-low p-3">
                              <div><dt className="text-on-surface-variant">Kto</dt><dd className="text-on-surface font-semibold">{selected.user ? `${selected.user.fullName} (${selected.user.email ?? "–"})` : "System"}</dd></div>
                              <div><dt className="text-on-surface-variant">Obiekt</dt><dd><EntityLink entity={selected.entity} entityId={selected.entityId} entityLabel={selected.entityLabel} />{selected.entityId && <span className="block tabular-nums text-on-surface-variant">ID: {selected.entityId}</span>}</dd></div>
                              <div><dt className="text-on-surface-variant">Kod akcji</dt><dd className="font-mono ui-allow-mono text-on-surface">{selected.action}</dd></div>
                              <div><dt className="text-on-surface-variant">Adres IP</dt><dd className="tabular-nums text-on-surface">{selected.ipAddress || "–"}</dd></div>
                              {selected.reason && <div className="sm:col-span-2"><dt className="text-on-surface-variant">Powód</dt><dd className="text-on-surface">{selected.reason}</dd></div>}
                          </dl>
                          {selected.oldValues != null && (
                              <div>
                                  <h4 className="text-xs font-bold text-on-surface-variant mb-1">Przed zmianą</h4>
                                  <pre className="p-3 rounded-xl border border-surface-container-high bg-surface-container-low tabular-nums text-xs overflow-x-auto max-h-60 text-on-surface">{JSON.stringify(selected.oldValues, null, 2)}</pre>
                              </div>
                          )}
                          {selected.newValues != null && (
                              <div>
                                  <h4 className="text-xs font-bold text-on-surface-variant mb-1">Po zmianie</h4>
                                  <pre className="p-3 rounded-xl border border-surface-container-high bg-surface-container-low tabular-nums text-xs overflow-x-auto max-h-60 text-on-surface">{JSON.stringify(selected.newValues, null, 2)}</pre>
                              </div>
                          )}
                      </div>
                  ),
              },
          ]
        : [];

    const field = "min-h-11 bg-surface-input border border-surface-container-high rounded-xl px-3 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Dziennik zdarzeń"
                subtitle="Historia zmian w panelu"
                actions={
                    <button type="button" onClick={() => load(filters)} disabled={isPending} className="min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer">
                        <RefreshCw className={`w-4 h-4 ${isPending ? "animate-spin" : ""}`} aria-hidden /> Odśwież
                    </button>
                }
            />

            <nav aria-label="Kategorie zdarzeń" className="flex flex-wrap gap-2">
                {[{ id: "ALL", label: "Wszystko" }, ...AUDIT_CATEGORIES.map((c) => ({ id: c.id, label: c.label })), { id: "OTHER", label: AUDIT_CATEGORY_LABEL.OTHER }].map((c) => {
                    const on = (filters.category ?? "ALL") === c.id;
                    return (
                        <button
                            key={c.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => set({ category: c.id, action: "ALL" })}
                            className={`min-h-11 px-3 rounded-xl text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                on ? "bg-primary text-on-primary border-primary" : "bg-surface-container border-surface-container-high text-on-surface-variant hover:text-on-surface"
                            }`}
                        >
                            {c.label}
                        </button>
                    );
                })}
            </nav>

            <section aria-label="Filtry" className="rounded-2xl border border-surface-container-high bg-surface-container p-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-2">
                <form
                    className="relative sm:col-span-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        load(filters);
                    }}
                >
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" aria-hidden />
                    <input value={filters.search ?? ""} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Powód, ID obiektu, operator…" aria-label="Szukaj" className={`${field} w-full pl-9`} />
                </form>
                <select aria-label="Kto" value={filters.actorId} onChange={(e) => set({ actorId: e.target.value })} className={field}>
                    <option value="ALL">Wszyscy</option>
                    <option value="SYSTEM">System (automatyczne)</option>
                    {actors.map((a) => <option key={a.id} value={a.id}>{a.fullName}</option>)}
                </select>
                <select aria-label="Co" value={filters.action} onChange={(e) => set({ action: e.target.value })} className={field}>
                    <option value="ALL">Wszystkie zdarzenia</option>
                    {AUDIT_ACTION_OPTIONS.filter((o) => !filters.category || filters.category === "ALL" || auditCategoryOf(o.value) === filters.category).map((o) => (
                        <option key={o.value} value={o.value}>
                            {o.label}
                        </option>
                    ))}
                </select>
                <select aria-label="Obiekt" value={filters.entity} onChange={(e) => set({ entity: e.target.value })} className={field}>
                    <option value="ALL">Wszystkie obiekty</option>
                    {ENTITIES.map((e) => <option key={e} value={e}>{auditEntityLabel(e)}</option>)}
                </select>
                <div className="flex gap-2 sm:col-span-2 xl:col-span-1">
                    <input type="date" aria-label="Od dnia" value={filters.from ?? ""} onChange={(e) => set({ from: e.target.value })} className={`${field} flex-1 min-w-0 px-2`} />
                    <input type="date" aria-label="Do dnia" value={filters.to ?? ""} onChange={(e) => set({ to: e.target.value })} className={`${field} flex-1 min-w-0 px-2`} />
                </div>
            </section>

            <DataGrid<AuditLogItem>
                columns={columns}
                data={logs}
                totalCount={logs.length}
                pageSize={25}
                exportFilename="dziennik-zdarzen"
                onRowClick={setSelected}
                emptyStateMessage="Brak zdarzeń dla wybranych filtrów."
            />
            {logs.length < total && (
                <button type="button" onClick={() => load(filters, true)} disabled={isPending} className="self-center min-h-11 px-4 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                    {isPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Wczytaj kolejne ({logs.length} z {total})
                </button>
            )}

            <DetailDrawer
                isOpen={Boolean(selected)}
                onClose={() => setSelected(null)}
                title={selected ? auditActionLabel(selected.action) : ""}
                subtitle={selected ? dt.format(new Date(selected.createdAt)) : ""}
                tabs={drawerTabs}
            />
        </div>
    );
}
