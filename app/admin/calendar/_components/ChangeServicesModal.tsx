"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertTriangle, ArrowRightLeft, Loader2 } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import {
    changeReservationServicesAction,
    getServiceChangeOptionsAction,
    previewServiceChangeAction,
    type ServiceChangeOptions,
    type ServiceChangePreview,
} from "../service-change-actions";

const CATEGORY: Record<string, string> = { HAIR: "Włosy", BEARD: "Broda", COMBO: "Pakiety", CARE: "Pielęgnacja" };

/**
 * „Zmień usługi” wizyty: wybór usług, podgląd nowej godziny końca, ceny i dopłaty.
 * Kolizja z następną wizytą blokuje zmianę, wyjście poza grafik wymaga potwierdzenia.
 */
export function ChangeServicesModal({ reservationId, onClose, onChanged }: { reservationId: string | null; onClose: () => void; onChanged: () => void }) {
    const [options, setOptions] = useState<ServiceChangeOptions | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<string[]>([]);
    const [preview, setPreview] = useState<ServiceChangePreview | null>(null);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [confirmOverrun, setConfirmOverrun] = useState(false);
    const [loading, startLoading] = useTransition();
    const [saving, startSaving] = useTransition();

    useEffect(() => {
        if (!reservationId) return;
        let alive = true;
        startLoading(async () => {
            const res = await getServiceChangeOptionsAction(reservationId);
            if (!alive) return;
            setError(res.error ?? null);
            setOptions(res.options ?? null);
            setSelected(res.options?.currentServiceIds ?? []);
            setPreview(null);
            setPreviewError(null);
        });
        return () => {
            alive = false;
        };
    }, [reservationId]);

    const changed = useMemo(() => {
        const cur = new Set(options?.currentServiceIds ?? []);
        return selected.length !== cur.size || selected.some((id) => !cur.has(id));
    }, [options, selected]);

    useEffect(() => {
        if (!reservationId || !options || !changed || selected.length === 0) return;
        let alive = true;
        const t = window.setTimeout(async () => {
            const res = await previewServiceChangeAction(reservationId, selected);
            if (!alive) return;
            setPreview(res.preview ?? null);
            setPreviewError(res.error ?? null);
            setConfirmOverrun(false);
        }, 250);
        return () => {
            alive = false;
            window.clearTimeout(t);
        };
    }, [reservationId, options, selected, changed]);

    const groups = useMemo(() => {
        const map = new Map<string, ServiceChangeOptions["services"]>();
        for (const s of options?.services ?? []) map.set(s.category, [...(map.get(s.category) ?? []), s]);
        return [...map.entries()];
    }, [options]);

    const close = () => {
        setOptions(null);
        setPreview(null);
        setError(null);
        onClose();
    };

    const save = () => {
        if (!reservationId) return;
        startSaving(async () => {
            const res = await changeReservationServicesAction(reservationId, selected, { confirmOverrun });
            if (res.code === "OVERRUN") {
                setPreview(res.preview ?? preview);
                return void notify.error(res.error ?? "Potwierdź przedłużenie wizyty.");
            }
            if (res.error) return void notify.error(res.error);
            const p = res.preview;
            notify.success(
                p ? `Usługi zmienione. Koniec ${p.newEndTime}, ${formatPLN(p.totalPrice)}${p.toCollect > 0 ? ` (dopłata ${formatPLN(p.toCollect)})` : ""}.` : "Usługi zmienione."
            );
            onChanged();
            close();
        });
    };

    const live = changed && selected.length > 0 ? preview : null;
    const blocked = Boolean(live?.conflict) || Boolean(previewError) || !changed || selected.length === 0 || (Boolean(live?.overrun) && !confirmOverrun);

    return (
        <Modal guardUnsavedChanges
            isOpen={Boolean(reservationId)}
            onClose={() => !saving && close()}
            size="lg"
            icon={<ArrowRightLeft className="w-5 h-5 text-primary" aria-hidden />}
            title={options ? `Zmień usługi: ${options.clientName}` : "Zmień usługi"}
            description={options ? `Start wizyty ${options.startTime}. Usługi, które zostają, zachowują cenę z rezerwacji.` : undefined}
            footer={
                <div className="flex flex-wrap justify-end gap-2 w-full">
                    <button type="button" onClick={close} disabled={saving} className="min-h-11 px-4 rounded-xl text-xs font-bold border border-surface-container-high text-on-surface cursor-pointer">
                        Anuluj
                    </button>
                    <button type="button" onClick={save} disabled={saving || blocked} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">
                        {saving ? "Zapisywanie…" : "Zapisz zmianę"}
                    </button>
                </div>
            }
        >
            {error ? (
                <p role="alert" className="text-sm text-danger-fg">{error}</p>
            ) : loading || !options ? (
                <p className="flex items-center gap-2 text-sm text-on-surface-variant"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Wczytywanie usług…</p>
            ) : (
                <div className="space-y-4">
                    {groups.map(([cat, list]) => (
                        <fieldset key={cat} className="space-y-1.5">
                            <legend className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1">{CATEGORY[cat] ?? cat}</legend>
                            {list.map((s) => (
                                <Checkbox
                                    key={s.id}
                                    checked={selected.includes(s.id)}
                                    onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))}
                                    label={
                                        <span className="flex items-center justify-between gap-3 w-full">
                                            <span>
                                                {s.name}
                                                {options.currentServiceIds.includes(s.id) && <span className="text-on-surface-variant"> · w rezerwacji</span>}
                                            </span>
                                            <span className="tabular-nums text-on-surface-variant whitespace-nowrap">
                                                {s.duration} min · {formatPLN(s.price)}
                                            </span>
                                        </span>
                                    }
                                    className="w-full rounded-xl border border-surface-container-high bg-surface-input px-3 text-sm"
                                />
                            ))}
                        </fieldset>
                    ))}

                    <section aria-live="polite" className="rounded-xl border border-surface-container-high bg-surface-container-low p-3 space-y-2 text-sm" data-testid="service-change-summary">
                        {!changed ? (
                            <p className="text-on-surface-variant">Zaznacz albo odznacz usługi, aby zobaczyć nową godzinę końca i cenę.</p>
                        ) : previewError ? (
                            <p className="text-danger-fg">{previewError}</p>
                        ) : !live ? (
                            <p className="text-on-surface-variant">Liczę…</p>
                        ) : (
                            <>
                                <p className="tabular-nums">
                                    Koniec: <s className="text-on-surface-variant">{live.oldEndTime}</s> <strong>{live.newEndTime}</strong> · Kwota: <strong>{formatPLN(live.totalPrice)}</strong>{" "}
                                    <span className={live.priceDelta >= 0 ? "text-on-surface-variant" : "text-success-fg"}>
                                        ({live.priceDelta >= 0 ? "+" : "−"}
                                        {formatPLN(Math.abs(live.priceDelta))})
                                    </span>
                                </p>
                                {live.prepaidOnline > 0 && (
                                    <p className="text-on-surface-variant">
                                        Opłacono online {formatPLN(live.prepaidOnline)} – przy kasie dopłata <strong className="text-on-surface">{formatPLN(live.toCollect)}</strong> (karta, BLIK albo gotówka).
                                    </p>
                                )}
                                {live.conflict && (
                                    <p className="flex items-start gap-2 text-danger-fg">
                                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                                        Koliduje z wizytą {live.conflict.clientName} o {live.conflict.time}. Najpierw przełóż tamtą wizytę.
                                    </p>
                                )}
                                {live.overrun && !live.conflict && (
                                    <label className="flex items-start gap-2 text-warning-fg cursor-pointer min-h-11">
                                        <Checkbox bare checked={confirmOverrun} onChange={(e) => setConfirmOverrun(e.target.checked)} className="mt-0.5" />
                                        <span>{live.overrun} Potwierdzam przedłużenie.</span>
                                    </label>
                                )}
                            </>
                        )}
                    </section>
                </div>
            )}
        </Modal>
    );
}
