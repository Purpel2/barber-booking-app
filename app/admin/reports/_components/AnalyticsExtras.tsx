"use client";

import { useEffect, useState } from "react";
import { Card } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import type { AnalyticsFilter } from "@/lib/admin/salon-analytics";
import { getAnalyticsExtrasAction, type AnalyticsExtras as Extras } from "../analytics-actions";

const CATEGORY: Record<string, string> = { HAIR: "Strzyżenie", BEARD: "Broda", COMBO: "Pakiety", CARE: "Pielęgnacja" };
const DAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];

/** Odcień komórki: 5 stopni intensywności akcentu (czytelne w obu motywach), zamknięte = wzór pusty. */
function cellClass(p: number): string {
    if (p < 0) return "bg-surface-container-lowest/40";
    if (p < 15) return "bg-primary/10";
    if (p < 35) return "bg-primary/25";
    if (p < 55) return "bg-primary/45";
    if (p < 75) return "bg-primary/65";
    return "bg-primary/90";
}

/**
 * Analityka dodatkowa: przychód według kategorii w wybranym okresie
 * i mapa obłożenia dzień × godzina z 8 tygodni (podstawa grafiku i promocji poza szczytem).
 */
export function AnalyticsExtras({ filter }: { filter: AnalyticsFilter }) {
    const [data, setData] = useState<Extras | null>(null);
    const [error, setError] = useState(false);
    const key = JSON.stringify(filter);

    useEffect(() => {
        let alive = true;
        getAnalyticsExtrasAction(JSON.parse(key) as AnalyticsFilter)
            .then((d) => {
                if (!alive) return;
                setData(d);
                setError(false);
            })
            .catch(() => {
                if (alive) setError(true);
            });
        return () => {
            alive = false;
        };
    }, [key]);

    if (error) return <p className="text-xs text-danger-fg">Nie udało się wczytać przychodu wg kategorii i mapy obłożenia.</p>;
    if (!data) return null;

    const max = Math.max(1, ...data.categoryRevenue.map((c) => c.revenue));
    const total = data.categoryRevenue.reduce((a, c) => a + c.revenue, 0);

    return (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 min-w-0">
            <Card variant="default" padding="lg" className="xl:col-span-2 min-w-0">
                <h3 className="text-sm font-bold text-on-surface mb-4">Przychód wg kategorii usług</h3>
                {data.categoryRevenue.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">Brak zakończonych wizyt w okresie.</p>
                ) : (
                    <ul className="space-y-3">
                        {data.categoryRevenue.map((c) => (
                            <li key={c.category} className="space-y-1">
                                <div className="flex items-baseline justify-between gap-2 text-xs">
                                    <span className="font-semibold text-on-surface">{CATEGORY[c.category] ?? c.category}</span>
                                    <span className="tabular-nums text-on-surface-variant">
                                        {formatPLN(c.revenue)} · {total > 0 ? Math.round((c.revenue / total) * 100) : 0}% · {c.visits} wiz.
                                    </span>
                                </div>
                                <div className="h-2 rounded-full bg-surface-container-high overflow-hidden" aria-hidden>
                                    <div className="h-full rounded-full bg-primary" style={{ width: `${(c.revenue / max) * 100}%` }} />
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </Card>

            <Card variant="default" padding="lg" className="xl:col-span-3 min-w-0">
                <h3 className="text-sm font-bold text-on-surface">Obłożenie foteli: dzień × godzina</h3>
                <p className="text-xs text-on-surface-variant mb-4">Ostatnie {data.heatmap.weeks} tygodni · zajęte minuty ÷ (godziny otwarcia × barberzy)</p>
                {data.heatmap.hours.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">Ustaw godziny otwarcia, aby zobaczyć obłożenie.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-separate border-spacing-1 text-xs" aria-label="Obłożenie w procentach">
                            <thead>
                                <tr>
                                    <th scope="col" className="sr-only">Dzień</th>
                                    {data.heatmap.hours.map((h) => (
                                        <th key={h} scope="col" className="font-medium text-on-surface-variant tabular-nums">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {DAYS.map((d, i) => (
                                    <tr key={d}>
                                        <th scope="row" className="pr-1 text-left font-medium text-on-surface-variant">
                                            {d}
                                        </th>
                                        {data.heatmap.hours.map((h) => {
                                            const cell = data.heatmap.cells.find((c) => c.dayOfWeek === i + 1 && c.hour === h);
                                            const p = cell?.percent ?? -1;
                                            return (
                                                <td
                                                    key={h}
                                                    className={`h-7 min-w-7 rounded-md text-center tabular-nums ${cellClass(p)} ${p >= 55 ? "text-on-primary" : "text-on-surface-variant"}`}
                                                    title={p < 0 ? `${d} ${h}:00, zamknięte` : `${d} ${h}:00, ${p}%`}
                                                >
                                                    <span className="sr-only">{p < 0 ? "zamknięte" : `${p}%`}</span>
                                                    <span aria-hidden className="hidden 2xl:inline">{p >= 0 ? p : ""}</span>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-on-surface-variant" aria-hidden>
                            Mniej
                            {[5, 25, 45, 65, 90].map((p) => (
                                <span key={p} className={`inline-block w-5 h-3 rounded ${cellClass(p)}`} />
                            ))}
                            Więcej
                        </p>
                    </div>
                )}
            </Card>
        </div>
    );
}
