"use client";

import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, ListChecks, Plus, Search, Tags, Trash2 } from "lucide-react";
import { Modal, Select } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import {
    describeOffPeakWindow,
    findPromotionCollisions,
    priceForPromoItem,
    validatePromoItem,
    type PromoItemPricing,
    type PromoPricingMode,
} from "@/lib/promotions-shared";
import type { AdminServiceItem } from "../../actions";
import { SERVICE_CATEGORY_LABEL, groupByCategory } from "@/lib/services/category";
import { saveItemsPromotionAction, type AdminPromotionItem } from "../actions";

const MODES: { id: PromoPricingMode; label: string }[] = [
    { id: "FIXED_PRICE", label: "Cena stała" },
    { id: "AMOUNT_OFF", label: "Kwota rabatu" },
    { id: "PERCENT_OFF", label: "Procent rabatu" },
];
const DAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];
const CATEGORY: Record<string, string> = SERVICE_CATEGORY_LABEL;
const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";
const toMin = (v: string) => {
    if (!/^\d{2}:\d{2}$/.test(v)) return null;
    const [h, m] = v.split(":").map(Number);
    return h * 60 + m;
};
const toHHMM = (m: number | null | undefined) => (m == null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/**
 * Kreator „Ceny promocyjne”: wybrane usługi i pakiety z ceną dla każdej pozycji (cena stała / kwota / %),
 * dni tygodnia, okno godzin i zakres dat. Promocje się nie sumują: przy wycenie wygrywa niższa cena,
 * a darmowa wizyta VIP zeruje cenę.
 */
export function PromotionItemsBuilder({
    services,
    promotions,
    editing,
    defaultStart,
    defaultEnd,
    onClose,
    onSaved,
}: {
    services: AdminServiceItem[];
    promotions: AdminPromotionItem[];
    editing: AdminPromotionItem | null;
    defaultStart: string;
    defaultEnd: string;
    onClose: () => void;
    onSaved: () => void;
}) {
    const [name, setName] = useState(editing?.name ?? "");
    const [startDate, setStartDate] = useState(editing ? dayKey(editing.startDate) : defaultStart);
    const [endDate, setEndDate] = useState(editing ? dayKey(editing.endDate) : defaultEnd);
    const [days, setDays] = useState<number[]>(editing?.daysOfWeek ?? []);
    const [timeFrom, setTimeFrom] = useState(toHHMM(editing?.startMinute));
    const [timeTo, setTimeTo] = useState(toHHMM(editing?.endMinute));
    const [items, setItems] = useState<PromoItemPricing[]>(editing?.items ?? []);
    const [query, setQuery] = useState("");
    const [bulkPercent, setBulkPercent] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const byId = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
    const candidateGroups = groupByCategory(
        services.filter((s) => s.isActive && !items.some((i) => i.serviceId === s.id)),
        query
    );

    const rows = items.map((i) => {
        const svc = byId.get(i.serviceId);
        const base = svc ? Number(svc.price) : 0;
        return { item: i, svc, base, check: validatePromoItem(i, base), price: priceForPromoItem(i, base) };
    });
    const startMinute = toMin(timeFrom);
    const endMinute = toMin(timeTo);
    const windowText = describeOffPeakWindow({ daysOfWeek: days, startMinute, endMinute });
    const collisions = findPromotionCollisions({ id: editing?.id, startDate, endDate, serviceIds: items.map((i) => i.serviceId) }, promotions, services);
    const invalid = rows.some((r) => "error" in r.check);

    const update = (serviceId: string, patch: Partial<PromoItemPricing>) => setItems((prev) => prev.map((i) => (i.serviceId === serviceId ? { ...i, ...patch } : i)));
    const add = (svc: AdminServiceItem) => {
        setItems((prev) => [...prev, { serviceId: svc.id, pricingMode: "PERCENT_OFF", value: 15 }]);
        setQuery("");
    };
    /** „Zaznacz kategorię”: dodaje wszystkie widoczne pozycje grupy z domyślnym −15% (wspólny rabat poniżej). */
    const addMany = (list: AdminServiceItem[]) =>
        setItems((prev) => [...prev, ...list.filter((s) => !prev.some((i) => i.serviceId === s.id)).map((s) => ({ serviceId: s.id, pricingMode: "PERCENT_OFF" as const, value: 15 }))]);
    const applyBulk = () => {
        const v = Number(bulkPercent.replace(",", "."));
        if (!(v > 0 && v < 100)) return notify.error("Podaj procent od 1 do 99.");
        setItems((prev) => prev.map((i) => ({ ...i, pricingMode: "PERCENT_OFF", value: v })));
    };

    const save = () => {
        setError(null);
        startTransition(async () => {
            const res = await saveItemsPromotionAction(
                { name, startDate, endDate, daysOfWeek: days, startMinute, endMinute, items },
                editing?.id
            );
            if (res.error) return setError(res.error);
            notify.success(editing ? "Promocja zaktualizowana." : "Promocja utworzona.");
            res.warnings?.forEach((w) => notify.error(w));
            onSaved();
        });
    };

    return (
        <Modal guardUnsavedChanges
            isDirty={items.length !== (editing?.items?.length ?? 0) ? true : undefined}
            isOpen
            onClose={() => !isPending && onClose()}
            size="workspace"
            icon={<Tags className="w-5 h-5 text-primary" aria-hidden />}
            title={editing ? "Edytuj ceny promocyjne" : "Nowe ceny promocyjne"}
            description="Wybrane usługi i pakiety z własną ceną. Promocje się nie sumują: wygrywa niższa cena."
            footer={
                <div className="flex flex-wrap items-center justify-end gap-2 w-full">
                    <button type="button" onClick={onClose} disabled={isPending} className="min-h-11 px-4 rounded-xl text-xs font-bold border border-surface-container-high text-on-surface cursor-pointer">
                        Anuluj
                    </button>
                    <button
                        type="button"
                        onClick={save}
                        disabled={isPending || !name.trim() || items.length === 0 || invalid}
                        className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center"
                    >
                        {isPending ? "Zapisywanie…" : editing ? "Zapisz zmiany" : "Utwórz promocję"}
                    </button>
                </div>
            }
        >
            <div className="space-y-6">
                <section aria-labelledby="pib-when" className="space-y-3">
                    <h3 id="pib-when" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">1. Nazwa i termin</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <label className="md:col-span-3 text-xs font-bold text-on-surface space-y-1">
                            <span>Nazwa *</span>
                            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} placeholder="np. Happy hours grudzień" />
                        </label>
                        <label className="text-xs font-bold text-on-surface space-y-1">
                            <span>Od *</span>
                            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} />
                        </label>
                        <label className="text-xs font-bold text-on-surface space-y-1">
                            <span>Do *</span>
                            <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} className={field} />
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            <label className="text-xs font-bold text-on-surface space-y-1">
                                <span>Godz. od</span>
                                <input type="time" value={timeFrom} onChange={(e) => setTimeFrom(e.target.value)} className={field} />
                            </label>
                            <label className="text-xs font-bold text-on-surface space-y-1">
                                <span>Godz. do</span>
                                <input type="time" value={timeTo} onChange={(e) => setTimeTo(e.target.value)} className={field} />
                            </label>
                        </div>
                    </div>
                    <div role="group" aria-label="Dni tygodnia" className="grid grid-cols-7 gap-1 max-w-xl">
                        {DAYS.map((d, i) => {
                            const on = days.includes(i + 1);
                            return (
                                <button
                                    key={d}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => setDays((prev) => (on ? prev.filter((x) => x !== i + 1) : [...prev, i + 1]))}
                                    className={`min-h-11 rounded-xl text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                        on ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface-variant"
                                    }`}
                                >
                                    {d}
                                </button>
                            );
                        })}
                    </div>
                    <p className="text-xs text-on-surface-variant" aria-live="polite">
                        Obowiązuje: <strong className="text-on-surface">{windowText || "codziennie, cały dzień"}</strong>, {startDate.split("-").reverse().join(".")}–{endDate.split("-").reverse().join(".")}
                    </p>
                </section>

                <section aria-labelledby="pib-items" className="space-y-3">
                    <h3 id="pib-items" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">2. Usługi i pakiety</h3>
                    <div className="relative max-w-xl">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" aria-hidden />
                        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj usługi lub pakietu" aria-label="Szukaj usługi lub pakietu" className={`${field} pl-9`} />
                    </div>
                    {candidateGroups.length > 0 ? (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3" data-testid="promo-picker">
                            {candidateGroups.map((g) => (
                                <section key={g.category} aria-labelledby={`pib-cat-${g.category}`} className="rounded-2xl border border-surface-container-high bg-surface-container-low p-3 space-y-2 min-w-0">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h4 id={`pib-cat-${g.category}`} className="text-xs font-bold text-on-surface">
                                            {g.label} <span className="text-on-surface-variant font-semibold tabular-nums">({g.items.length})</span>
                                        </h4>
                                        <button
                                            type="button"
                                            onClick={() => addMany(g.items)}
                                            className="min-h-11 px-3 rounded-xl text-xs font-bold text-primary inline-flex items-center gap-1.5 cursor-pointer hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            <ListChecks className="w-4 h-4" aria-hidden />
                                            Zaznacz kategorię<span className="sr-only">: {g.label}</span>
                                        </button>
                                    </div>
                                    <ul className="flex flex-wrap gap-2 max-h-48 overflow-y-auto" aria-label={`Dodaj do promocji: ${g.label}`}>
                                        {g.items.map((s) => (
                                            <li key={s.id}>
                                                <button
                                                    type="button"
                                                    onClick={() => add(s)}
                                                    data-testid="promo-candidate"
                                                    className="min-h-11 px-3 rounded-xl border border-surface-container-high bg-surface-input text-xs text-on-surface inline-flex items-center gap-1.5 cursor-pointer hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                >
                                                    <Plus className="w-3.5 h-3.5 text-primary" aria-hidden />
                                                    {s.name} <span className="text-on-surface-variant tabular-nums">{formatPLN(Number(s.price))}</span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    ) : (
                        query.trim() && <p className="text-xs text-on-surface-variant">Brak usług pasujących do „{query.trim()}”.</p>
                    )}

                    {rows.length > 0 && (
                        <>
                            <div className="flex flex-wrap items-end gap-2">
                                <label className="text-xs font-bold text-on-surface space-y-1">
                                    <span>Ten sam rabat dla wszystkich (%)</span>
                                    <input value={bulkPercent} onChange={(e) => setBulkPercent(e.target.value)} inputMode="decimal" className={`${field} w-32`} />
                                </label>
                                <button type="button" onClick={applyBulk} className="min-h-11 px-3 rounded-xl text-xs font-bold border border-surface-container-high text-on-surface cursor-pointer hover:bg-surface-container-high">
                                    Zastosuj
                                </button>
                            </div>
                            <ul className="divide-y divide-surface-container-high rounded-xl border border-surface-container-high">
                                {rows.map(({ item, svc, base, check, price }) => (
                                    <li key={item.serviceId} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_9rem_7rem_9rem_auto] items-center gap-2 p-3">
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-on-surface truncate">{svc?.name ?? "Usługa usunięta"}</p>
                                            <p className="text-xs text-on-surface-variant tabular-nums">
                                                {CATEGORY[svc?.category ?? ""] ?? ""} · bazowo {formatPLN(base)}
                                            </p>
                                        </div>
                                        <Select
                                            aria-label={`Tryb ceny: ${svc?.name ?? ""}`}
                                            value={item.pricingMode}
                                            onChange={(e) => update(item.serviceId, { pricingMode: e.target.value as PromoPricingMode })}
                                        >
                                            {MODES.map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.label}
                                                </option>
                                            ))}
                                        </Select>
                                        <label className="sr-only" htmlFor={`pib-v-${item.serviceId}`}>Wartość: {svc?.name}</label>
                                        <input
                                            id={`pib-v-${item.serviceId}`}
                                            inputMode="decimal"
                                            value={String(item.value)}
                                            onChange={(e) => update(item.serviceId, { value: Number(e.target.value.replace(",", ".")) || 0 })}
                                            className={`${field} tabular-nums`}
                                            aria-invalid={"error" in check}
                                        />
                                        <p className="text-sm tabular-nums" aria-live="polite">
                                            {"error" in check ? (
                                                <span className="text-danger-fg text-xs">{check.error}</span>
                                            ) : (
                                                <>
                                                    <strong className="text-primary">{formatPLN(price)}</strong>{" "}
                                                    <span className="text-xs text-on-surface-variant">(−{check.percentOff}%)</span>
                                                    {check.warning && <span className="block text-xs text-warning-fg">{check.warning}</span>}
                                                </>
                                            )}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setItems((prev) => prev.filter((i) => i.serviceId !== item.serviceId))}
                                            aria-label={`Usuń ${svc?.name ?? "pozycję"}`}
                                            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg hover:bg-danger-bg cursor-pointer justify-self-end"
                                        >
                                            <Trash2 className="w-4 h-4" aria-hidden />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </section>

                {rows.length > 0 && (
                    <section aria-labelledby="pib-preview" className="space-y-3">
                        <h3 id="pib-preview" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">3. Podgląd dla klienta</h3>
                        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                            {rows
                                .filter((r) => !("error" in r.check))
                                .map(({ item, svc, base, price }) => (
                                    <li key={item.serviceId} className="rounded-xl border border-surface-container-high bg-surface-container-low p-3 flex items-center justify-between gap-3">
                                        <span className="text-sm text-on-surface truncate">{svc?.name}</span>
                                        <span className="text-right tabular-nums shrink-0">
                                            <span className="block text-xs text-on-surface-variant line-through">{formatPLN(base)}</span>
                                            <span className="text-sm font-black text-primary">{formatPLN(price)}</span>
                                        </span>
                                    </li>
                                ))}
                        </ul>
                        {windowText && <p className="text-xs text-on-surface-variant">Na /services cena pokaże się jako oferta warunkowa: „{windowText}”.</p>}
                        {collisions.length > 0 && (
                            <div className="rounded-xl border border-warning-border bg-warning-bg p-3 space-y-1">
                                <p className="flex items-center gap-1.5 text-xs font-bold text-warning-fg">
                                    <AlertTriangle className="w-4 h-4" aria-hidden /> Kolizje (zapis możliwy, wygra niższa cena)
                                </p>
                                <ul className="text-xs text-on-surface space-y-0.5">
                                    {collisions.map((c, i) => (
                                        <li key={i}>
                                            {c.serviceName}: aktywna promocja „{c.promotionName}”
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </section>
                )}

                {error && (
                    <p role="alert" className="text-sm text-danger-fg">
                        {error}
                    </p>
                )}
            </div>
        </Modal>
    );
}
