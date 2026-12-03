"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Download, FileText, Loader2, Printer } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { Modal } from "@/app/admin/_kit/ui";
import { downloadCsvRows } from "@/lib/admin/csv-exporter";
import { authorizeDataExportAction } from "@/app/admin/_actions/export-actions";
import { useViewerCan } from "@/app/admin/_components/AdminViewerProvider";
import { getBarberPayoutStatementAction, type BarberCommissionItem, type PayoutStatement, type ReportFilters } from "../actions";

const TYPE_LABEL: Record<string, string> = { APPOINTMENT: "Wizyta", PRODUCT_SALE: "Dopłata (archiwum)", REFUND: "Zwrot", MEMBERSHIP: "Klub VIP", TIP: "Napiwek" };
const dt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const zl = (n: number) => `${n.toFixed(2).replace(".", ",")} zł`;

/** Drukowalne zestawienie (przeglądarka → "Zapisz jako PDF"). */
function statementHtml(s: PayoutStatement): string {
    const rows = s.lines
        .map(
            (l) =>
                `<tr><td>${esc(dt.format(new Date(l.createdAt)))}</td><td>${esc(l.number)}</td><td>${TYPE_LABEL[l.type] ?? l.type}</td><td class="r">${zl(l.serviceBase)}</td><td class="r">${l.servicePercent}%</td><td class="r">${zl(l.productBase)}</td><td class="r">${l.productPercent}%</td><td class="r">${zl(l.tip)}</td><td class="r">${zl(l.serviceCommission + l.productCommission)}</td></tr>`
        )
        .join("");
    const t = s.totals;
    return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Zestawienie wypłaty — ${esc(s.barber.name)}</title>
<style>body{font:12px system-ui,sans-serif;color:#111;margin:24px}h1{font-size:18px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}.r{text-align:right}tfoot td{font-weight:700}.sum{margin-top:16px;width:320px;margin-left:auto}.sum td{border:0}</style></head>
<body><h1>Zestawienie wypłaty: ${esc(s.barber.name)}</h1><div>Okres: ${s.period.fromKey} – ${s.period.toKey} · wygenerowano ${esc(dt.format(new Date(s.generatedAt)))}</div>
<table><thead><tr><th>Data</th><th>Dokument</th><th>Typ</th><th class="r">Usługi</th><th class="r">%</th><th class="r">Produkty</th><th class="r">%</th><th class="r">Napiwek</th><th class="r">Prowizja</th></tr></thead><tbody>${rows}</tbody></table>
<table class="sum"><tr><td>Usługi (netto po zwrotach)</td><td class="r">${zl(t.serviceRevenue)}</td></tr><tr><td>Produkty (netto po zwrotach)</td><td class="r">${zl(t.productRevenue)}</td></tr><tr><td>Zwroty odjęte</td><td class="r">−${zl(t.refundsDeducted)}</td></tr><tr><td>Prowizja od usług</td><td class="r">${zl(t.serviceCommission)}</td></tr><tr><td>Prowizja od produktów</td><td class="r">${zl(t.productCommission)}</td></tr><tr><td>Napiwki</td><td class="r">${zl(t.tipsTotal)}</td></tr><tr><td><b>Do wypłaty</b></td><td class="r"><b>${zl(t.totalPayout)}</b></td></tr></table>
<p style="margin-top:24px;color:#666">Zestawienie operacyjne z księgi salonu Fresh Cut. Nie stanowi dokumentu księgowego.</p>
<script>window.onload=function(){window.print()}</script></body></html>`;
}

/** Prowizje i zestawienia wypłat (stawki edytuje się w profilu barbera: Zespół). */
export function CommissionsPanel({ commissions, filters }: { commissions: BarberCommissionItem[]; filters: ReportFilters }) {
    const canExport = useViewerCan("EXPORT_DATA");
    const [statement, setStatement] = useState<PayoutStatement | null>(null);
    const statementHasProducts = Boolean(statement && (statement.totals.productRevenue !== 0 || statement.totals.productCommission !== 0));
    const [loadingId, setLoadingId] = useState<string | null>(null);
    const [, startTransition] = useTransition();

    const open = (barberId: string) => {
        setLoadingId(barberId);
        startTransition(async () => {
            const res = await getBarberPayoutStatementAction(barberId, filters);
            setLoadingId(null);
            if (res.error || !res.statement) return void notify.error(res.error ?? "Nie udało się pobrać zestawienia.");
            setStatement(res.statement);
        });
    };

    const exportStatementCsv = async (s: PayoutStatement) => {
        const filename = `wyplata-${s.barber.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${s.period.fromKey}_${s.period.toKey}`;
        const auth = await authorizeDataExportAction({ filename, rowCount: s.lines.length, scope: "payout-statement" });
        if (!auth.ok) return void notify.error(auth.error ?? "Brak uprawnień do eksportu.");
        downloadCsvRows(
            filename,
            ["Data", "Dokument", "Typ", "Usługi (zł)", "Stawka usługi %", "Produkty (zł)", "Stawka produkty %", "Napiwek (zł)", "Prowizja (zł)"],
            [
                ...s.lines.map((l) => [dt.format(new Date(l.createdAt)), l.number, TYPE_LABEL[l.type] ?? l.type, l.serviceBase, l.servicePercent, l.productBase, l.productPercent, l.tip, Math.round((l.serviceCommission + l.productCommission) * 100) / 100]),
                ["RAZEM", "", "", s.totals.serviceRevenue, "", s.totals.productRevenue, "", s.totals.tipsTotal, s.totals.netCommission],
                ["DO WYPŁATY", "", "", "", "", "", "", "", s.totals.totalPayout],
            ]
        );
    };

    const exportSummaryCsv = async () => {
        const filename = "prowizje-barberow";
        const auth = await authorizeDataExportAction({ filename, rowCount: commissions.length, scope: "commissions" });
        if (!auth.ok) return void notify.error(auth.error ?? "Brak uprawnień do eksportu.");
        downloadCsvRows(
            filename,
            ["Barber", "Wizyty", "Usługi (zł)", "Produkty (zł)", "Zwroty odjęte (zł)", "Prowizja usługi (zł)", "Prowizja produkty (zł)", "Napiwki (zł)", "Do wypłaty (zł)"],
            commissions.map((c) => [c.barberName, c.appointmentsCount, c.serviceRevenue, c.productRevenue, c.refundsDeducted, c.serviceCommissionAmount, c.productCommissionAmount, c.tipsTotal, c.totalPayout])
        );
    };

    const printStatement = (s: PayoutStatement) => {
        const w = window.open("", "_blank");
        if (!w) return void notify.error("Zezwól na wyskakujące okna, aby wydrukować zestawienie.");
        w.document.write(statementHtml(s));
        w.document.close();
    };

    return (
        <section className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-on-surface-variant">
                    Liczone od rozliczonych wizyt i sprzedaży (po rabatach, bez napiwków); zwrot pomniejsza okres, w którym go zrobiono.{" "}
                    <Link href="/admin/staff" className="text-primary hover:underline">Ustaw stawki w profilu barbera</Link>
                </p>
                {canExport && (
                    <button type="button" onClick={exportSummaryCsv} className="min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer">
                        <Download className="w-4 h-4" aria-hidden /> Eksport CSV
                    </button>
                )}
            </div>
            <ul className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {commissions.map((c) => (
                    <li key={c.barberId} className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3 min-w-0">
                        <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                <Avatar seed={c.barberId} src={c.barberImageUrl} name={c.barberName} size="md" />
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-on-surface truncate">{c.barberName}</p>
                                    <p className="text-xs text-on-surface-variant">{c.appointmentsCount} wizyt · stawka {c.serviceCommissionPercent}%</p>
                                </div>
                            </div>
                            <div className="text-right shrink-0">
                                <p className="text-xs text-on-surface-variant">Do wypłaty</p>
                                <p className="text-lg font-bold text-primary">{formatPLN(c.totalPayout)}</p>
                            </div>
                        </div>
                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                            {[
                                ["Usługi", formatPLN(c.serviceRevenue)],
                                ...(c.productRevenue !== 0 ? [["Kosmetyki (archiwum)", formatPLN(c.productRevenue)]] : []),
                                ["Napiwki", formatPLN(c.tipsTotal)],
                                ["Zwroty", c.refundsDeducted > 0 ? `−${formatPLN(c.refundsDeducted)}` : "—"],
                            ].map(([k, v]) => (
                                <div key={k} className="rounded-xl bg-surface-container-low border border-surface-container-high p-2">
                                    <dt className="text-on-surface-variant">{k}</dt>
                                    <dd className="font-bold text-on-surface">{v}</dd>
                                </div>
                            ))}
                        </dl>
                        <button type="button" onClick={() => open(c.barberId)} disabled={loadingId === c.barberId} className="min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                            {loadingId === c.barberId ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <FileText className="w-4 h-4 text-primary" aria-hidden />}
                            Zestawienie wypłaty
                        </button>
                    </li>
                ))}
            </ul>

            <Modal
                isOpen={Boolean(statement)}
                onClose={() => setStatement(null)}
                title={statement ? `Wypłata: ${statement.barber.name}` : ""}
                size="lg"
                footer={
                    statement && (
                        <div className="flex flex-wrap justify-end gap-2 w-full">
                            <button type="button" onClick={() => printStatement(statement)} className="min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer">
                                <Printer className="w-4 h-4" aria-hidden /> Drukuj / PDF
                            </button>
                            {canExport && (
                                <button type="button" onClick={() => exportStatementCsv(statement)} className="min-h-11 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                                    <Download className="w-4 h-4" aria-hidden /> CSV
                                </button>
                            )}
                        </div>
                    )
                }
            >
                {statement && (
                    <div className="space-y-3 text-xs">
                        <p className="text-on-surface-variant">Okres {statement.period.fromKey} – {statement.period.toKey} · {statement.lines.length} pozycji</p>
                        <div className="overflow-x-auto rounded-xl border border-surface-container-high">
                            <table className="w-full min-w-140">
                                <thead className="text-on-surface-variant text-left">
                                    <tr className="border-b border-surface-container-high">
                                        <th className="p-2">Data</th>
                                        <th className="p-2">Typ</th>
                                        <th className="p-2 text-right">Usługi</th>
                                        {statementHasProducts && <th className="p-2 text-right">Kosmetyki</th>}
                                        <th className="p-2 text-right">Napiwek</th>
                                        <th className="p-2 text-right">Prowizja</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {statement.lines.map((l) => (
                                        <tr key={l.transactionId} className={`border-b border-surface-container-high last:border-0 ${l.type === "REFUND" ? "text-danger-fg" : "text-on-surface"}`}>
                                            <td className="p-2 whitespace-nowrap">{dt.format(new Date(l.createdAt))}<span className="block tabular-nums text-on-surface-variant">{l.number}</span></td>
                                            <td className="p-2">{TYPE_LABEL[l.type] ?? l.type}</td>
                                            <td className="p-2 text-right">{formatPLN(l.serviceBase)}</td>
                                            {statementHasProducts && <td className="p-2 text-right">{formatPLN(l.productBase)}</td>}
                                            <td className="p-2 text-right">{formatPLN(l.tip)}</td>
                                            <td className="p-2 text-right font-bold">{formatPLN(l.serviceCommission + l.productCommission)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {[
                                ["Prowizja usługi", statement.totals.serviceCommission],
                                ...(statementHasProducts ? [["Prowizja kosmetyki (archiwum)", statement.totals.productCommission]] : []),
                                ["Napiwki", statement.totals.tipsTotal],
                                ["Do wypłaty", statement.totals.totalPayout],
                            ].map(([k, v]) => (
                                <div key={k as string} className="rounded-xl bg-surface-container-low border border-surface-container-high p-2">
                                    <dt className="text-on-surface-variant">{k}</dt>
                                    <dd className="font-bold text-on-surface">{formatPLN(v as number)}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                )}
            </Modal>
        </section>
    );
}
