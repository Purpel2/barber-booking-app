"use client";

import { useState, useTransition } from "react";
import { Crown, Power, Trash2 } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive/ConfirmDestructive";
import { notify } from "@/lib/ui/notify";
import { firstMonthPrice, promoLabel, validatePlanDiscount, type PromoDiscountType } from "@/lib/membership/promo-shared";
import {
    createMembershipPromotionAction,
    deleteMembershipPromotionAction,
    getMembershipPromotionsAction,
    toggleMembershipPromotionAction,
    type AdminMembershipPromotion,
    type MembershipPlanOption,
} from "../membership-actions";

const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";
const btn = "min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const dateFmt = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", year: "numeric" });
const fmtDay = (key: string) => dateFmt.format(new Date(`${key}T12:00:00Z`));
const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());

function statusOf(p: AdminMembershipPromotion) {
    const today = todayKey();
    if (!p.isActive) return { tone: "muted" as const, label: "Wyłączona" };
    if (p.endDate < today) return { tone: "muted" as const, label: "Zakończona" };
    if (p.startDate > today) return { tone: "neutral" as const, label: "Zaplanowana" };
    return { tone: "success" as const, label: "Trwa" };
}

/**
 * Promocje Klubu VIP w zakładce Promocje: rabat na pierwszy miesiąc subskrypcji (kupon Stripe, nakładany automatycznie).
 * `createOpen` steruje oknem z wyboru typu promocji w PromotionsClient.
 */
export function VipPromotions({
    initialPromotions,
    plans,
    createOpen,
    onCloseCreate,
}: {
    initialPromotions: AdminMembershipPromotion[];
    plans: MembershipPlanOption[];
    createOpen: boolean;
    onCloseCreate: () => void;
}) {
    const [promotions, setPromotions] = useState(initialPromotions);
    const [toDelete, setToDelete] = useState<AdminMembershipPromotion | null>(null);
    const [isPending, startTransition] = useTransition();

    const reload = async () => setPromotions((await getMembershipPromotionsAction()).promotions);
    const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? "plan archiwalny";

    const toggle = (p: AdminMembershipPromotion) =>
        startTransition(async () => {
            const res = await toggleMembershipPromotionAction(p.id);
            if (res.error) return void notify.error(res.error);
            notify.success(p.isActive ? "Promocja wyłączona – rabat zniknął z płatności." : "Promocja włączona.");
            await reload();
        });

    return (
        <section aria-labelledby="vip-promos-title" className="rounded-2xl border border-surface-container-high bg-surface-container p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="vip-promos-title" className="flex items-center gap-2 text-sm font-bold text-on-surface">
                    <Crown className="w-4 h-4 text-primary" aria-hidden /> Promocje Klubu VIP
                </h2>
                <p className="text-xs text-on-surface-variant">Rabat tylko na pierwszy miesiąc subskrypcji, naliczany automatycznie w płatności Stripe.</p>
            </div>

            {promotions.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-2">Brak promocji na Klub VIP. Utwórz ją przyciskiem „Utwórz promocję”.</p>
            ) : (
                <ul className="divide-y divide-surface-container-high/70">
                    {promotions.map((p) => {
                        const st = statusOf(p);
                        return (
                            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                <div className="min-w-0 space-y-1">
                                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-on-surface">
                                        <span className="truncate">{p.name}</span>
                                        <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                                        {p.isActive && p.plans.some((x) => !x.hasCoupon) && <StatusBadge tone="danger">Brak kuponu w Stripe</StatusBadge>}
                                    </p>
                                    <p className="text-xs text-on-surface-variant">
                                        Pierwszy miesiąc · {fmtDay(p.startDate)} – {fmtDay(p.endDate)}
                                    </p>
                                    <ul className="flex flex-wrap gap-1.5">
                                        {p.plans.map((x) => {
                                            const plan = plans.find((pl) => pl.id === x.planId);
                                            return (
                                                <li key={x.planId} className="text-xs rounded-xl bg-surface-input border border-surface-container-high px-2.5 py-1 tabular-nums">
                                                    <span className="font-bold text-on-surface">{planName(x.planId)}</span>{" "}
                                                    <span className="text-on-surface-variant">
                                                        {promoLabel(x)}
                                                        {plan ? `, 1. miesiąc ${firstMonthPrice(plan.price, x)} zł` : ""}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button type="button" onClick={() => toggle(p)} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                        <Power className="w-4 h-4" aria-hidden /> {p.isActive ? "Wyłącz" : "Włącz"}
                                    </button>
                                    <button type="button" onClick={() => setToDelete(p)} disabled={isPending} aria-label={`Usuń promocję ${p.name}`} className={`${btn} min-w-11 px-3 text-on-surface-variant hover:text-danger-fg`}>
                                        <Trash2 className="w-4 h-4" aria-hidden />
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            {createOpen && (
                <CreateVipPromotionModal
                    plans={plans}
                    onClose={onCloseCreate}
                    onCreated={async () => {
                        onCloseCreate();
                        await reload();
                    }}
                />
            )}

            <ConfirmDestructive
                isOpen={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={async () => {
                    if (!toDelete) return;
                    const res = await deleteMembershipPromotionAction(toDelete.id);
                    if (res.error) return void notify.error(res.error);
                    notify.success("Promocja usunięta.");
                    setToDelete(null);
                    await reload();
                }}
                title="Usunąć promocję Klubu VIP?"
                description={`„${toDelete?.name ?? ""}” zniknie ze strony i z płatności. Klienci, którzy już kupili z rabatem, zachowują go.`}
                confirmButtonText="Usuń promocję"
                isDestructive
            />
        </section>
    );
}

interface Row {
    included: boolean;
    discountType: PromoDiscountType;
    value: string;
}

function CreateVipPromotionModal({ plans, onClose, onCreated }: { plans: MembershipPlanOption[]; onClose: () => void; onCreated: () => void }) {
    const sellable = plans.filter((p) => p.hasStripePrice);
    const [name, setName] = useState("");
    const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(sellable.map((p) => [p.id, { included: false, discountType: "PERCENTAGE", value: "" }])));
    const [startDate, setStartDate] = useState(todayKey);
    const [endDate, setEndDate] = useState("");
    const [isPending, startTransition] = useTransition();

    const num = (v: string) => Number(v.replace(",", "."));
    const setRow = (id: string, patch: Partial<Row>) => setRows((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
    const included = sellable.filter((p) => rows[p.id]?.included);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        for (const p of included) {
            const r = rows[p.id];
            const err = validatePlanDiscount(p.name, p.price, { discountType: r.discountType, discountValue: num(r.value) });
            if (err) return void notify.error(err);
        }
        startTransition(async () => {
            const res = await createMembershipPromotionAction({
                name,
                startDate,
                endDate,
                plans: included.map((p) => ({ planId: p.id, discountType: rows[p.id].discountType, discountValue: num(rows[p.id].value) })),
            });
            if (res.error) return void notify.error(res.error);
            notify.success("Promocja zapisana – rabaty działają w płatności Stripe.");
            onCreated();
        });
    };

    return (
        <Modal
            guardUnsavedChanges
            isOpen
            onClose={onClose}
            title="Promocja Klubu VIP"
            subtitle="Rabat tylko na pierwszy miesiąc; cena zaokrąglana w dół do pełnych złotych"
            icon={<Crown className="w-5 h-5 text-primary" aria-hidden />}
            size="lg"
            footer={
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
                    <button type="button" onClick={onClose} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface-variant hover:text-on-surface`}>
                        Anuluj
                    </button>
                    <button type="submit" form="vip-promo-form" disabled={isPending || included.length === 0} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                        {isPending ? "Zapisywanie…" : "Zapisz promocję"}
                    </button>
                </div>
            }
        >
            {sellable.length === 0 ? (
                <p className="text-xs text-on-surface-variant">Żaden aktywny plan nie ma ceny w Stripe. Uzupełnij ją w zakładce Klub VIP.</p>
            ) : (
                <form id="vip-promo-form" onSubmit={submit} className="space-y-4">
                    <label className="block text-xs font-bold text-on-surface">
                        Nazwa (widoczna dla klientów)
                        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder="np. Start w Klubie" className={`${field} mt-1`} />
                    </label>

                    <fieldset className="space-y-2">
                        <legend className="text-xs font-bold text-on-surface mb-1">Plany i rabaty – zaznacz plany objęte promocją i wpisz rabat dla każdego</legend>
                        <ul className="space-y-2">
                            {sellable.map((p) => {
                                const r = rows[p.id];
                                const v = num(r.value);
                                const err = r.included && r.value.trim() ? validatePlanDiscount(p.name, p.price, { discountType: r.discountType, discountValue: v }) : null;
                                return (
                                    <li key={p.id} className={`rounded-xl border p-3 space-y-2 ${r.included ? "border-primary/40 bg-surface-input" : "border-surface-container-high opacity-70"}`}>
                                        <Checkbox label={`${p.name} – ${p.price} zł / msc`} checked={r.included} onChange={(e) => setRow(p.id, { included: e.target.checked })} />
                                        {r.included && (
                                            <div className="grid grid-cols-[1fr_1fr] sm:grid-cols-[8rem_7rem_1fr] items-center gap-2">
                                                <select aria-label={`Rodzaj rabatu: ${p.name}`} value={r.discountType} onChange={(e) => setRow(p.id, { discountType: e.target.value as PromoDiscountType })} className={field}>
                                                    <option value="PERCENTAGE">Procent</option>
                                                    <option value="FIXED_AMOUNT">Kwota (zł)</option>
                                                </select>
                                                <input
                                                    aria-label={`Wartość rabatu: ${p.name}`}
                                                    inputMode="decimal"
                                                    value={r.value}
                                                    onChange={(e) => setRow(p.id, { value: e.target.value })}
                                                    placeholder={r.discountType === "PERCENTAGE" ? "np. 10" : "np. 30"}
                                                    required
                                                    className={`${field} tabular-nums`}
                                                />
                                                <p className={`col-span-2 sm:col-span-1 text-xs tabular-nums ${err ? "text-danger-fg" : "text-on-surface-variant"}`} aria-live="polite">
                                                    {err ?? (v > 0 ? `1. miesiąc ${firstMonthPrice(p.price, { discountType: r.discountType, discountValue: v })} zł, potem ${p.price} zł` : "Wpisz rabat")}
                                                </p>
                                            </div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </fieldset>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="text-xs font-bold text-on-surface">
                            Od
                            <input type="date" min={todayKey()} value={startDate} onChange={(e) => setStartDate(e.target.value)} required className={`${field} mt-1`} />
                        </label>
                        <label className="text-xs font-bold text-on-surface">
                            Do (włącznie)
                            <input type="date" min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} required className={`${field} mt-1`} />
                        </label>
                    </div>
                </form>
            )}
        </Modal>
    );
}
