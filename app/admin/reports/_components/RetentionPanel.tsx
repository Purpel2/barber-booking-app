"use client";

import type { RetentionReportRow } from "../actions";

const fmt = (v: number | null) => (v === null ? "—" : `${v.toFixed(1).replace(".", ",")}%`);

/** Retencja per barber: rebook, powrót w ciągu 6 tyg., nieobecności. */
export function RetentionPanel({ rows }: { rows: RetentionReportRow[] }) {
    return (
        <section className="space-y-2 min-w-0" aria-labelledby="retention-h">
            <h2 id="retention-h" className="text-sm font-bold text-on-surface">Retencja klientów</h2>
            <p className="text-xs text-on-surface-variant">
                Rebook: kolejna wizyta umówiona najpóźniej 24 h po zakończeniu. Powrót: kolejna wizyta w ciągu 6 tygodni (liczone dla wizyt sprzed ≥ 6 tyg.). No-show: nieobecności / (zakończone + nieobecności).
            </p>
            <div className="rounded-2xl border border-surface-container-high bg-surface-container overflow-x-auto">
                <table className="w-full text-xs min-w-140">
                    <thead className="text-on-surface-variant text-left">
                        <tr className="border-b border-surface-container-high">
                            <th className="px-4 py-3">Barber</th>
                            <th className="px-4 py-3 text-right">Wizyty</th>
                            <th className="px-4 py-3 text-right">Rebook</th>
                            <th className="px-4 py-3 text-right">Powrót ≤ 6 tyg.</th>
                            <th className="px-4 py-3 text-right">No-show</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r) => (
                            <tr key={r.barberId} className="border-b border-surface-container-high last:border-0">
                                <td className="px-4 py-3 font-semibold text-on-surface">{r.barberName}</td>
                                <td className="px-4 py-3 text-right text-on-surface">{r.completed}</td>
                                <td className="px-4 py-3 text-right text-on-surface">{fmt(r.rebookRate)}<span className="block text-on-surface-variant">{r.rebooked}/{r.completed}</span></td>
                                <td className="px-4 py-3 text-right text-on-surface">{fmt(r.returnRate)}<span className="block text-on-surface-variant">{r.returned}/{r.returnEligible}</span></td>
                                <td className={`p-3 text-right ${r.noShowRate !== null && r.noShowRate >= 10 ? "text-danger-fg font-bold" : "text-on-surface"}`}>{fmt(r.noShowRate)}<span className="block text-on-surface-variant font-normal">{r.noShows}</span></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
