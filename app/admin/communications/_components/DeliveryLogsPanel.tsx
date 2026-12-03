"use client";

import { useState, useTransition } from "react";
import { Search, FileText, RefreshCw, CheckCircle2, XCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { getDeliveryLogsAction, type DeliveryLogItem } from "../actions";

/** Dziennik doręczeń. */
export function DeliveryLogsPanel({ initialLogs, initialTotal }: { initialLogs: DeliveryLogItem[]; initialTotal: number }) {
    const [deliveryLogs, setDeliveryLogs] = useState<DeliveryLogItem[]>(initialLogs);
    const [totalDeliveryLogsCount, setTotalDeliveryLogsCount] = useState<number>(initialTotal);
    const [logsChannelFilter, setLogsChannelFilter] = useState<string>("ALL");
    const [logsStatusFilter, setLogsStatusFilter] = useState<string>("ALL");
    const [logsSearch, setLogsSearch] = useState<string>("");
    const [logsPage, setLogsPage] = useState<number>(1);
    const [isLoadingLogs, setIsLoadingLogs] = useState(false);
    const [, startTransition] = useTransition();

    function handleLoadDeliveryLogs(page = 1, channel = logsChannelFilter, status = logsStatusFilter, search = logsSearch) {
        setIsLoadingLogs(true);
        startTransition(async () => {
            const res = await getDeliveryLogsAction({
                page,
                limit: 25,
                channel,
                status,
                search,
            });
            setIsLoadingLogs(false);
            if (res.logs) {
                setDeliveryLogs(res.logs);
                setTotalDeliveryLogsCount(res.totalCount);
                setLogsPage(res.page);
            }
        });
    }

    return (
                <div className="bg-surface-container border border-surface-container-high rounded-2xl p-6 shadow-xl space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-2 text-primary mb-1">
                                <FileText className="w-5 h-5 text-primary" />
                                <h2 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                                    Dziennik Doręczeń Powiadomień (Delivery Logs)
                                </h2>
                            </div>
                            <p className="text-xs text-on-surface-variant">
                                Rejestr doręczeń wiadomości w aplikacji i e-mail z kampanii oraz automatycznych przypomnień.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={logsSearch}
                                    onChange={(e) => {
                                        setLogsSearch(e.target.value);
                                        handleLoadDeliveryLogs(1, logsChannelFilter, logsStatusFilter, e.target.value);
                                    }}
                                    placeholder="Szukaj po odbiorcy, tytule..."
                                    className="bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl pl-8 pr-3 py-2 outline-none w-44 sm:w-56"
                                />
                            </div>

                            <select
                                value={logsChannelFilter}
                                onChange={(e) => {
                                    setLogsChannelFilter(e.target.value);
                                    handleLoadDeliveryLogs(1, e.target.value, logsStatusFilter, logsSearch);
                                }}
                                className="bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs font-bold rounded-xl px-3 py-2 outline-none cursor-pointer"
                            >
                                <option value="ALL">Wszystkie kanały</option>
                                <option value="IN_APP">Dzwonek In-App</option>
                                <option value="EMAIL">E-mail</option>
                            </select>

                            <select
                                value={logsStatusFilter}
                                onChange={(e) => {
                                    setLogsStatusFilter(e.target.value);
                                    handleLoadDeliveryLogs(1, logsChannelFilter, e.target.value, logsSearch);
                                }}
                                className="bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs font-bold rounded-xl px-3 py-2 outline-none cursor-pointer"
                            >
                                <option value="ALL">Wszystkie statusy</option>
                                <option value="SENT">Wysłane</option>
                                <option value="DELIVERED">Doręczone</option>
                                <option value="QUEUED">W kolejce</option>
                                <option value="BOUNCED">Odbite</option>
                                <option value="FAILED">Błędy</option>
                                <option value="SKIPPED">Pominięte (kanał wyłączony)</option>
                            </select>

                            <button
                                type="button"
                                onClick={() => handleLoadDeliveryLogs(logsPage, logsChannelFilter, logsStatusFilter, logsSearch)}
                                disabled={isLoadingLogs}
                                className="p-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-on-surface transition-colors cursor-pointer disabled:opacity-50"
                                title="Odśwież dziennik"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? "animate-spin text-primary" : ""}`} />
                            </button>
                        </div>
                    </div>

                    {deliveryLogs.length === 0 ? (
                        <div className="p-8 text-center text-xs text-on-surface-variant bg-surface-container-lowest rounded-2xl border border-surface-container-high/60">
                            Brak zarejestrowanych doręczeń dla wybranych kryteriów filtrowania.
                        </div>
                    ) : (
                        <div className="border border-surface-container-high rounded-2xl bg-surface-container-lowest overflow-hidden shadow-sm">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs text-on-surface">
                                    <thead className="bg-surface-container text-on-surface-variant uppercase text-xs tracking-wider border-b border-surface-container-high">
                                        <tr>
                                            <th className="py-3 px-4">Data i czas</th>
                                            <th className="py-3 px-4">Odbiorca</th>
                                            <th className="py-3 px-4">Kanał</th>
                                            <th className="py-3 px-4">Kampania / Powiązanie</th>
                                            <th className="py-3 px-4">Status</th>
                                            <th className="py-3 px-4 text-right">Informacje</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-surface-container-high/40">
                                        {deliveryLogs.map((log) => {
                                            const isEmail = log.channel.startsWith("EMAIL");
                                            const isSuccess = log.status === "DELIVERED" || log.status === "SENT";

                                            return (
                                                <tr key={log.id} className="hover:bg-surface-container/50 transition-colors">
                                                    <td className="py-3 px-4 tabular-nums text-xs text-on-surface-variant whitespace-nowrap">
                                                        {formatDateTime(log.sentAt, "dd.MM.yyyy, HH:mm:ss")}
                                                    </td>
                                                    <td className="py-3 px-4">
                                                        <div className="font-bold text-on-surface">
                                                            {log.userName || (log.userId ? `Użytkownik (${log.userId.slice(-6)})` : "Gość")}
                                                        </div>
                                                        <div className="text-xs tabular-nums text-on-surface-variant">
                                                            {log.recipient}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 px-4 whitespace-nowrap">
                                                        <span
                                                            className={`px-2 py-0.5 rounded-md text-xs font-black uppercase tracking-wider border ${
                                                                isEmail
                                                                    ? "bg-primary/10 text-primary border-primary/30"
                                                                    : "bg-chart-3/10 text-chart-3 border-chart-3/30"
                                                            }`}
                                                        >
                                                            {log.channel}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 px-4 text-on-surface-variant">
                                                        {log.campaignTitle ? (
                                                            <div className="font-semibold text-on-surface line-clamp-1">
                                                                📢 {log.campaignTitle}
                                                            </div>
                                                        ) : log.referenceId ? (
                                                            <div className="tabular-nums text-xs text-primary">
                                                                Wizyta #{log.referenceId.slice(-8)}
                                                            </div>
                                                        ) : (
                                                            <span className="italic text-on-surface-variant/60">-</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-4 whitespace-nowrap">
                                                        {isSuccess ? (
                                                            <span className="inline-flex items-center gap-1.5 text-success-fg font-bold text-xs">
                                                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
                                                                <span>{log.status === "SENT" ? "Wysłano" : "Doręczono"}</span>
                                                            </span>
                                                        ) : log.status === "QUEUED" || log.status === "PROCESSING" || log.status === "SKIPPED" || log.status === "CANCELLED" ? (
                                                            <span className="inline-flex items-center gap-1.5 text-on-surface-variant font-bold text-xs">
                                                                <span>{{ QUEUED: "W kolejce", PROCESSING: "Wysyłanie", SKIPPED: "Pominięto", CANCELLED: "Anulowano" }[log.status]}</span>
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1.5 text-danger-fg font-bold text-xs" title={log.error || ""}>
                                                                <XCircle className="w-3.5 h-3.5" aria-hidden />
                                                                <span>{log.status === "BOUNCED" ? "Odbity" : log.status === "COMPLAINED" ? "Zgłoszony jako spam" : "Błąd wysyłki"}</span>
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-4 text-right text-xs text-on-surface-variant tabular-nums">
                                                        {log.error ? (
                                                            <span className="text-danger-fg truncate max-w-xs block ml-auto" title={log.error}>
                                                                {log.error}
                                                            </span>
                                                        ) : (
                                                            <span className="text-on-surface-variant/40">OK</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <div className="p-3 bg-surface-container border-t border-surface-container-high flex items-center justify-between text-xs text-on-surface-variant">
                                <div>
                                    Łącznie wpisów: <strong className="text-on-surface">{totalDeliveryLogsCount}</strong> (Strona {logsPage} z {Math.max(1, Math.ceil(totalDeliveryLogsCount / 25))})
                                </div>
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => handleLoadDeliveryLogs(logsPage - 1)}
                                        disabled={logsPage <= 1 || isLoadingLogs}
                                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-surface-container-high disabled:opacity-40 text-on-surface cursor-pointer"
                                        title="Poprzednia strona"
                                    >
                                        <ChevronLeft className="w-4 h-4" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleLoadDeliveryLogs(logsPage + 1)}
                                        disabled={logsPage >= Math.ceil(totalDeliveryLogsCount / 25) || isLoadingLogs}
                                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-surface-container-high disabled:opacity-40 text-on-surface cursor-pointer"
                                        title="Następna strona"
                                    >
                                        <ChevronRight className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            
    );
}
