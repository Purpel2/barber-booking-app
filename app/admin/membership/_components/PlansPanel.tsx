"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { PopularBadgeSettings } from "./PopularBadgeSettings";
import { pickPopularPlanId } from "@/lib/membership/popular-plan";
import { Modal } from "@/app/admin/_kit/ui";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { notify } from "@/lib/ui/notify";
import { formatPLN } from "@/lib/format";
import {
    createMembershipPlan,
    deleteMembershipPlan,
    toggleMembershipPlanStatus,
    updateMembershipPlan,
    type AdminMembershipPlanItem,
    type PlanInput,
} from "../actions";

const emptyPlan: PlanInput = { name: "", price: 149, features: [], stripePriceId: "", fullServicesCount: 1, refreshServicesCount: 0 };

/** Ustawienia pakietów (widok drugorzędny). Usuwanie tylko pakietów bez historii subskrypcji. */
export function PlansPanel({ plans, popularThreshold }: { plans: AdminMembershipPlanItem[]; popularThreshold: number | null }) {
    const popularPlanId = pickPopularPlanId(
        plans.filter((p) => p.isActive).map((p) => ({ planId: p.id, count: p.activeSubscriptionsCount })),
        popularThreshold
    );
    const router = useRouter();
    const [editing, setEditing] = useState<{ id: string | null; data: PlanInput; features: string } | null>(null);
    const [toDelete, setToDelete] = useState<AdminMembershipPlanItem | null>(null);
    const [isPending, startTransition] = useTransition();

    const open = (p?: AdminMembershipPlanItem) =>
        setEditing(
            p
                ? {
                      id: p.id,
                      data: { name: p.name, price: p.price, features: p.features, stripePriceId: p.stripePriceId ?? "", fullServicesCount: p.fullServicesCount, refreshServicesCount: p.refreshServicesCount },
                      features: p.features.join("\n"),
                  }
                : { id: null, data: emptyPlan, features: "" }
        );

    const save = () => {
        if (!editing) return;
        const payload = { ...editing.data, features: editing.features.split("\n").map((f) => f.trim()).filter(Boolean) };
        startTransition(async () => {
            const res = editing.id ? await updateMembershipPlan(editing.id, payload) : await createMembershipPlan(payload);
            if (res.error) return void notify.error(res.error);
            notify.success("Pakiet zapisany.");
            setEditing(null);
            router.refresh();
        });
    };

    const toggle = (p: AdminMembershipPlanItem) =>
        startTransition(async () => {
            const res = await toggleMembershipPlanStatus(p.id);
            if (res.error) return void notify.error(res.error);
            router.refresh();
        });

    const confirmDelete = async () => {
        if (!toDelete) return;
        const res = await deleteMembershipPlan(toDelete.id);
        if (res.error) notify.error(res.error);
        else router.refresh();
        setToDelete(null);
    };

    const set = (patch: Partial<PlanInput>) => editing && setEditing({ ...editing, data: { ...editing.data, ...patch } });
    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const iconBtn = "min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <section className="space-y-3">
            <PopularBadgeSettings initial={popularThreshold} plans={plans} popularPlanId={popularPlanId} />
            <div className="flex justify-end">
                <button type="button" onClick={() => open()} className="min-h-11 px-3 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                    <Plus className="w-4 h-4" aria-hidden /> Nowy pakiet
                </button>
            </div>
            <ul className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                {plans.map((p) => (
                    <li key={p.id} className={`rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-2 ${p.isActive ? "" : "opacity-60"}`}>
                        <div className="flex items-start justify-between gap-2">
                            <div>
                                <p className="text-sm font-bold text-on-surface flex items-center gap-1.5">
                                    {p.name}
                                    {p.id === popularPlanId && <Star className="w-3.5 h-3.5 text-primary fill-primary" aria-label="Najczęściej wybierany" />}
                                </p>
                                <p className="text-xs text-on-surface-variant">
                                    {formatPLN(p.price)} / {p.interval} · {p.activeSubscriptionsCount} aktywnych · {p.fullServicesCount} wiz.
                                    {p.refreshServicesCount ? ` + ${p.refreshServicesCount} odśw.` : ""}
                                </p>
                            </div>
                            <div className="flex shrink-0">
                                <button type="button" onClick={() => open(p)} className={iconBtn} aria-label={`Edytuj ${p.name}`}><Pencil className="w-4 h-4" aria-hidden /></button>
                                <button type="button" onClick={() => toggle(p)} disabled={isPending} className={iconBtn} aria-label={p.isActive ? `Archiwizuj ${p.name}` : `Przywróć ${p.name}`} title={p.isActive ? "Archiwizuj (ukryj w sprzedaży)" : "Przywróć do sprzedaży"}>
                                    {p.isActive ? <Archive className="w-4 h-4" aria-hidden /> : <ArchiveRestore className="w-4 h-4" aria-hidden />}
                                </button>
                                <button type="button" onClick={() => setToDelete(p)} disabled={p.totalSubscriptionsCount > 0} className={`${iconBtn} hover:text-danger`} aria-label={`Usuń ${p.name}`} title={p.totalSubscriptionsCount > 0 ? "Pakiet ma historię subskrypcji – tylko archiwizacja" : "Usuń"}>
                                    <Trash2 className="w-4 h-4" aria-hidden />
                                </button>
                            </div>
                        </div>
                        {!p.stripePriceId && p.isActive && (
                            <p className="text-xs text-warning-fg rounded-xl border border-warning-border bg-warning-bg p-2">Pakiet nie jest jeszcze podłączony do płatności online.</p>
                        )}
                    </li>
                ))}
            </ul>

            {editing && (
                <Modal guardUnsavedChanges
                    isOpen
                    onClose={() => setEditing(null)}
                    title={editing.id ? "Edycja pakietu" : "Nowy pakiet"}
                    size="lg"
                    footer={
                        <div className="flex justify-end gap-2 w-full">
                            <button type="button" onClick={() => setEditing(null)} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">Anuluj</button>
                            <button type="button" onClick={save} disabled={isPending} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">Zapisz</button>
                        </div>
                    }
                >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="text-xs font-bold text-on-surface">Nazwa<input value={editing.data.name} onChange={(e) => set({ name: e.target.value })} className={`${field} mt-1`} /></label>
                        <label className="text-xs font-bold text-on-surface">Cena prezentowana (zł / msc)<input type="number" min={1} value={editing.data.price} onChange={(e) => set({ price: Number(e.target.value) })} className={`${field} mt-1`} /></label>
                        <label className="text-xs font-bold text-on-surface sm:col-span-2">
                            ID ceny Stripe
                            <input value={editing.data.stripePriceId ?? ""} onChange={(e) => set({ stripePriceId: e.target.value })} placeholder="price_…" className={`${field} mt-1 font-mono ui-allow-mono`} />
                            <span className="block font-normal text-on-surface-variant mt-1">Klient zapłaci kwotę ustawioną w Stripe – sprawdź, czy jest taka sama.</span>
                        </label>
                        <label className="text-xs font-bold text-on-surface">Wizyty / okres<input type="number" min={0} value={editing.data.fullServicesCount ?? 0} onChange={(e) => set({ fullServicesCount: Number(e.target.value) })} className={`${field} mt-1`} /></label>
                        <label className="text-xs font-bold text-on-surface">Odświeżenia / okres<input type="number" min={0} value={editing.data.refreshServicesCount ?? 0} onChange={(e) => set({ refreshServicesCount: Number(e.target.value) })} className={`${field} mt-1`} /></label>
                        <label className="text-xs font-bold text-on-surface sm:col-span-2">
                            Korzyści (jedna w linii)
                            <textarea rows={4} value={editing.features} onChange={(e) => setEditing({ ...editing, features: e.target.value })} aria-describedby="plan-features-help" className="w-full mt-1 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl p-3 outline-none" />
                            <span id="plan-features-help" className="block font-normal text-on-surface-variant mt-1">
                                Klient widzi te linie dokładnie tak, jak je wpiszesz – np. „Zniżka -10% na kosmetyki (płatność i odbiór w salonie)”.
                            </span>
                        </label>
                    </div>
                </Modal>
            )}

            <ConfirmDestructive
                isOpen={Boolean(toDelete)}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Usuń pakiet"
                description={`„${toDelete?.name ?? ""}” nie ma subskrypcji i zostanie usunięty trwale.`}
                confirmButtonText="Usuń"
                isDestructive
            />
        </section>
    );
}
