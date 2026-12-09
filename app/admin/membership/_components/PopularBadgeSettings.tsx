"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@/app/admin/_kit/ui/Switch";
import { notify } from "@/lib/ui/notify";
import { pluralPl } from "@/lib/format";
import { setVipPopularThresholdAction, type AdminMembershipPlanItem } from "../actions";

/**
 * Ustawienie etykiety „Najczęściej wybierany”: włącznik, próg aktywnych subskrypcji i podgląd, który pakiet ją teraz ma.
 * @param initial - Zapisany próg albo null (wyłączona).
 * @param plans - Pakiety z liczbą aktywnych subskrypcji.
 * @param popularPlanId - Pakiet, który ma etykietę przy zapisanym progu.
 */
export function PopularBadgeSettings({
    initial,
    plans,
    popularPlanId,
}: {
    initial: number | null;
    plans: AdminMembershipPlanItem[];
    popularPlanId: string | null;
}) {
    const router = useRouter();
    const [enabled, setEnabled] = useState(initial !== null);
    const [threshold, setThreshold] = useState(String(initial ?? 5));
    const [isPending, startTransition] = useTransition();

    const value = enabled ? Number(threshold) : null;
    const dirty = value !== initial;
    const leader = plans.filter((p) => p.isActive).sort((a, b) => b.activeSubscriptionsCount - a.activeSubscriptionsCount)[0];
    const popular = plans.find((p) => p.id === popularPlanId);

    const status = initial === null
        ? "Etykieta jest wyłączona."
        : popular
          ? `Teraz ma ją „${popular.name}” (${popular.activeSubscriptionsCount} ${pluralPl(popular.activeSubscriptionsCount, "aktywna subskrypcja", "aktywne subskrypcje", "aktywnych subskrypcji")}).`
          : leader && leader.activeSubscriptionsCount >= initial
            ? "Teraz nie wyświetla się: kilka pakietów ma tyle samo subskrypcji."
            : `Teraz nie wyświetla się: najwięcej subskrypcji ma ${leader ? `„${leader.name}” (${leader.activeSubscriptionsCount})` : "żaden pakiet"}, próg to ${initial}.`;

    const save = () =>
        startTransition(async () => {
            const res = await setVipPopularThresholdAction(value);
            if (res.error) return void notify.error(res.error);
            notify.success("Zapisano ustawienie etykiety.");
            router.refresh();
        });

    const field =
        "w-24 min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

    return (
        <div className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3">
            <Switch
                checked={enabled}
                onCheckedChange={setEnabled}
                label="Etykieta „Najczęściej wybierany”"
                description="Dostaje ją pakiet z największą liczbą aktywnych subskrypcji, gdy osiągnie próg. Przy remisie nie wyświetla się."
            />
            <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-bold text-on-surface">
                    Pokazuj od (aktywnych subskrypcji)
                    <input
                        type="number"
                        min={1}
                        max={1000}
                        inputMode="numeric"
                        value={threshold}
                        disabled={!enabled}
                        onChange={(e) => setThreshold(e.target.value)}
                        className={`${field} mt-1 block`}
                    />
                </label>
                <button
                    type="button"
                    onClick={save}
                    disabled={!dirty || isPending}
                    className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors items-center justify-center"
                >
                    Zapisz
                </button>
            </div>
            <p className="text-xs text-on-surface-variant">{status}</p>
        </div>
    );
}
