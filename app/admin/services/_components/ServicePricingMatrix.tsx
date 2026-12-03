"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useEffect, useState, useTransition } from "react";
import { Grid3x3, Info } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { ServiceThumbnail, type ServiceCatalogEntry } from "@/lib/ui/ServiceThumbnail";
import { Spinner } from "@/lib/ui/Spinner";
import { notify } from "@/lib/ui/notify";
import {
    getServicePricingMatrixAction,
    setBarberPerformsServiceAction,
    upsertBarberServiceOverrideAction,
    type PricingMatrix,
    type PricingMatrixCell,
} from "../actions";

interface ServicePricingMatrixProps {
    onChanged?: () => void;
    catalog?: ServiceCatalogEntry[];
}

type Draft = { price: string; duration: string };

const cellKey = (serviceId: string, barberId: string) => `${serviceId}:${barberId}`;

/**
 * Cennik zespołu: Usługi (wiersze) × Barberzy (kolumny). W komórce: czy wykonuje, stawka i czas.
 * Puste pole = wartość bazowa usługi. Zapis po opuszczeniu pola (blur / Enter).
 */
export function ServicePricingMatrix({ onChanged, catalog = [] }: ServicePricingMatrixProps) {
    const [matrix, setMatrix] = useState<PricingMatrix | null>(null);
    const [drafts, setDrafts] = useState<Record<string, Draft>>({});
    const [savingKey, setSavingKey] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    useEffect(() => {
        let alive = true;
        getServicePricingMatrixAction()
            .then((m) => alive && setMatrix(m))
            .catch(() => alive && notify.error("Nie udało się pobrać cennika zespołu."));
        return () => {
            alive = false;
        };
    }, []);

    const reload = () => {
        startTransition(async () => {
            setMatrix(await getServicePricingMatrixAction());
            onChanged?.();
        });
    };

    const draftFor = (serviceId: string, barberId: string, cell: PricingMatrixCell): Draft =>
        drafts[cellKey(serviceId, barberId)] ?? {
            price: cell.customPrice != null ? String(cell.customPrice) : "",
            duration: cell.customDuration != null ? String(cell.customDuration) : "",
        };

    const commitCell = (serviceId: string, barberId: string, basePrice: number, baseDuration: number) => {
        const key = cellKey(serviceId, barberId);
        const draft = drafts[key];
        if (!draft || !matrix) return;
        const row = matrix.rows.find((r) => r.serviceId === serviceId);
        const cell = row?.cells[barberId];
        if (!row || !cell) return;

        const priceNum = draft.price.trim() === "" ? null : Number(draft.price.replace(",", "."));
        const durationNum = draft.duration.trim() === "" ? null : Number(draft.duration);
        if ((priceNum != null && !(priceNum >= 0)) || (durationNum != null && !(Number.isInteger(durationNum) && durationNum >= 5))) {
            notify.error("Cena ≥ 0 zł, czas ≥ 5 min (pełne minuty).");
            return;
        }
        const customPrice = priceNum === basePrice ? null : priceNum;
        const customDuration = durationNum === baseDuration ? null : durationNum;
        if (customPrice === cell.customPrice && customDuration === cell.customDuration) return;

        setSavingKey(key);
        startTransition(async () => {
            const res = await upsertBarberServiceOverrideAction({ serviceId, barberId, customPrice, customDuration });
            setSavingKey(null);
            if (res.error) {
                notify.error(res.error);
                return;
            }
            setDrafts((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
            reload();
        });
    };

    const togglePerforms = (serviceId: string, barberId: string, performs: boolean) => {
        setSavingKey(cellKey(serviceId, barberId));
        startTransition(async () => {
            const res = await setBarberPerformsServiceAction({ serviceId, barberId, performs });
            setSavingKey(null);
            if (res.error) {
                notify.error(res.error);
                return;
            }
            reload();
        });
    };

    if (!matrix) {
        return (
            <div className="flex justify-center py-16">
                <Spinner />
            </div>
        );
    }

    const inputClass =
        "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-2 outline-none focus-visible:ring-2 focus-visible:ring-primary tabular-nums";

    return (
        <section aria-label="Cennik zespołu" className="flex flex-col gap-3 min-w-0">
            <div className="flex items-start gap-2 rounded-2xl border border-surface-container-high bg-surface-container p-3 text-xs text-on-surface-variant">
                <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden />
                <p>
                    Puste pole = cena i czas bazowe usługi. Zmiana zapisuje się po opuszczeniu pola. Odznaczenie „wykonuje” ukrywa
                    usługę u tego barbera w rezerwacji online i w walk-inie. Stawka barbera jest ceną katalogową — promocje liczą się od niej.
                </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-surface-container-high bg-surface-container">
                <table className="w-full text-xs border-collapse">
                    <thead>
                        <tr className="border-b border-surface-container-high">
                            <th scope="col" className="sticky left-0 z-10 bg-surface-container text-left p-3 min-w-48">
                                <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-on-surface-variant">
                                    <Grid3x3 className="w-3.5 h-3.5 text-primary" aria-hidden />
                                    Usługa (baza)
                                </span>
                            </th>
                            {matrix.barbers.map((b) => (
                                <th key={b.id} scope="col" className="p-3 min-w-44 text-left">
                                    <span className="flex items-center gap-2">
                                        <Avatar seed={b.id} src={b.imageUrl} name={b.name} size="xs" shape="rounded" />
                                        <span className="min-w-0">
                                            <span className="block font-bold text-on-surface truncate">{b.name}</span>
                                            <span className="block text-on-surface-variant truncate">{b.role}</span>
                                        </span>
                                    </span>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {matrix.rows.map((row) => (
                            <tr key={row.serviceId} className={`border-b border-surface-container-high/60 ${row.isActive ? "" : "opacity-60"}`}>
                                <th scope="row" className="sticky left-0 z-10 bg-surface-container text-left p-3 align-top">
                                    <span className="flex items-start gap-3">
                                        <ServiceThumbnail
                                            services={[{ name: row.name, imageUrl: catalog.find((c) => c.name === row.name)?.imageUrl ?? null }]}
                                            catalog={catalog}
                                            size="sm"
                                        />
                                        <span className="min-w-0">
                                            <span className="block font-bold text-on-surface">{row.name}</span>
                                            <span className="block text-on-surface-variant mt-0.5 tabular-nums">
                                                {row.basePrice} zł · {row.baseDuration} min · bufor {row.bufferTime} min
                                            </span>
                                        </span>
                                    </span>
                                    <span className="flex flex-wrap gap-1 mt-1">
                                        {row.isAddon && (
                                            <span className="px-1.5 py-0.5 rounded-xl bg-primary/15 text-primary border border-primary/30">Dodatek</span>
                                        )}
                                        {!row.isActive && (
                                            <span className="px-1.5 py-0.5 rounded-xl bg-surface-container-high text-on-surface-variant">Ukryta</span>
                                        )}
                                        {row.performedByAll && (
                                            <span className="px-1.5 py-0.5 rounded-xl bg-surface-container-high text-on-surface-variant">Cały zespół</span>
                                        )}
                                    </span>
                                </th>
                                {matrix.barbers.map((b) => {
                                    const cell = row.cells[b.id];
                                    const key = cellKey(row.serviceId, b.id);
                                    const draft = draftFor(row.serviceId, b.id, cell);
                                    const isSaving = savingKey === key;
                                    return (
                                        <td key={b.id} className="p-2 align-top">
                                            <div className={`rounded-xl border p-2 space-y-1.5 ${cell.performs ? "border-surface-container-high" : "border-dashed border-surface-container-high opacity-60"}`}>
                                                <label className="min-h-11 flex items-center gap-2 cursor-pointer text-on-surface">
                                                    <Checkbox bare
                                                        checked={cell.performs}
                                                        disabled={isPending}
                                                        onChange={(e) => togglePerforms(row.serviceId, b.id, e.target.checked)}
                                                    />
                                                    <span className="font-semibold">Wykonuje</span>
                                                    {isSaving && <Spinner size="sm" />}
                                                </label>
                                                {cell.performs && (
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        <label className="block">
                                                            <span className="sr-only">Cena {row.name} — {b.name} (zł)</span>
                                                            <input
                                                                inputMode="decimal"
                                                                value={draft.price}
                                                                placeholder={`${row.basePrice} zł`}
                                                                onChange={(e) =>
                                                                    setDrafts((prev) => ({ ...prev, [key]: { ...draft, price: e.target.value } }))
                                                                }
                                                                onBlur={() => commitCell(row.serviceId, b.id, row.basePrice, row.baseDuration)}
                                                                onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                                                                className={`${inputClass} ${cell.customPrice != null ? "border-primary/60" : ""}`}
                                                            />
                                                        </label>
                                                        <label className="block">
                                                            <span className="sr-only">Czas {row.name} — {b.name} (min)</span>
                                                            <input
                                                                inputMode="numeric"
                                                                value={draft.duration}
                                                                placeholder={`${row.baseDuration} min`}
                                                                onChange={(e) =>
                                                                    setDrafts((prev) => ({ ...prev, [key]: { ...draft, duration: e.target.value } }))
                                                                }
                                                                onBlur={() => commitCell(row.serviceId, b.id, row.basePrice, row.baseDuration)}
                                                                onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                                                                className={`${inputClass} ${cell.customDuration != null ? "border-primary/60" : ""}`}
                                                            />
                                                        </label>
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
