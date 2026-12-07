"use client";

import { useState, useTransition } from "react";
import { notify } from "@/lib/ui/notify";
import { formatPLN } from "@/lib/format";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { SERVICE_CATEGORY_LABEL, SERVICE_CATEGORY_ORDER } from "@/lib/services/category";
import type { VipServiceMode } from "@/lib/membership/vip-benefit";
import { setServiceVipModeAction, type VipServiceItem } from "../actions";

const MODES: { id: VipServiceMode; label: string }[] = [
    { id: "FULL", label: "Pełna wizyta" },
    { id: "REFRESH", label: "Odświeżenie" },
    { id: "NONE", label: "Nie objęta" },
];

/**
 * Usługi w pakiecie VIP: dla każdej usługi głównej wybór puli, z której klient ją rozlicza.
 * @param services - Usługi główne z bieżącym trybem.
 */
export function VipServicesPanel({ services }: { services: VipServiceItem[] }) {
    const [modes, setModes] = useState<Record<string, VipServiceMode>>(() => Object.fromEntries(services.map((s) => [s.id, s.mode])));
    const [savingId, setSavingId] = useState<string | null>(null);
    const [, startTransition] = useTransition();

    const change = (service: VipServiceItem, mode: VipServiceMode) => {
        const previous = modes[service.id];
        if (previous === mode) return;
        setModes((m) => ({ ...m, [service.id]: mode }));
        setSavingId(service.id);
        startTransition(async () => {
            const res = await setServiceVipModeAction(service.id, mode);
            setSavingId(null);
            if (res.error) {
                setModes((m) => ({ ...m, [service.id]: previous }));
                notify.error(res.error);
            }
        });
    };

    const groups = SERVICE_CATEGORY_ORDER.map((category) => ({ category, items: services.filter((s) => s.category === category) })).filter((g) => g.items.length > 0);

    return (
        <section className="space-y-4">
            <div className="rounded-2xl border border-surface-container-high bg-surface-container p-4 text-xs text-on-surface-variant space-y-1">
                <p>
                    <strong className="text-on-surface">Pełna wizyta</strong> rozlicza się z puli darmowych wizyt.{" "}
                    <strong className="text-on-surface">Odświeżenie</strong> z puli odświeżeń, a gdy jej brak, z puli wizyt.{" "}
                    <strong className="text-on-surface">Nie objęta</strong>: klient VIP płaci wg cennika.
                </p>
                <p>Dodatki (np. broda do strzyżenia) są zawsze płatne. Limity puli ustawisz w zakładce „Ustawienia pakietów”.</p>
            </div>

            {groups.length === 0 && <p className="text-xs text-on-surface-variant">Brak usług głównych.</p>}

            {groups.map((g) => (
                <div key={g.category} className="space-y-2">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">{SERVICE_CATEGORY_LABEL[g.category]}</h2>
                    <ul className="rounded-2xl border border-surface-container-high bg-surface-container divide-y divide-surface-container-high">
                        {g.items.map((s) => (
                            <li key={s.id} className="p-3 flex flex-col md:flex-row md:items-center gap-3">
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-on-surface break-words flex flex-wrap items-center gap-2">
                                        <span>{s.name}</span>
                                        {!s.isActive && <StatusBadge tone="muted">Ukryta</StatusBadge>}
                                    </p>
                                    <p className="text-xs text-on-surface-variant">{formatPLN(s.price)}</p>
                                </div>
                                <div
                                    role="radiogroup"
                                    aria-label={`Pakiet VIP: ${s.name}`}
                                    aria-busy={savingId === s.id}
                                    className="grid grid-cols-3 gap-1 rounded-xl border border-surface-container-high bg-surface-container-lowest p-1 w-full md:w-auto md:min-w-96"
                                >
                                    {MODES.map((m) => {
                                        const active = modes[s.id] === m.id;
                                        return (
                                            <button
                                                key={m.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={active}
                                                onClick={() => change(s, m.id)}
                                                className={`min-h-11 px-2 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                                    active
                                                        ? m.id === "NONE"
                                                            ? "bg-surface-container-highest text-on-surface"
                                                            : "bg-primary text-on-primary"
                                                        : "text-on-surface-variant hover:text-on-surface"
                                                }`}
                                            >
                                                {m.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </section>
    );
}
