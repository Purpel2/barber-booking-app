"use client";

import { useState, useTransition } from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import { PLAN_COLLISION_LABEL, hhmm, type PlanCollision } from "@/lib/staff/month-plan";
import { reassignReservationAction } from "../exception-actions";
import type { CollisionResolution } from "../month-plan-actions";

type Choice = CollisionResolution | "MOVE";

const dateFmt = (d: string) => new Intl.DateTimeFormat("pl-PL", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/**
 * Wizyty poza nowym grafikiem: Zostaw (zmiana wydłużona), Powiadom klienta (link: nowy termin / zwrot –
 * wygasa, gdy recepcja sama przepisze wizytę), Przenieś do innego barbera (od razu, ta sama godzina).
 */
export function PlanCollisionsModal({
    collisions,
    barbers,
    onClose,
    onResolved,
    onMoved,
}: {
    collisions: PlanCollision[];
    barbers: { id: string; name: string }[];
    onClose: () => void;
    onResolved: (resolutions: Record<string, CollisionResolution>) => void;
    onMoved: () => void;
}) {
    const [choice, setChoice] = useState<Record<string, Choice>>(() => Object.fromEntries(collisions.map((c) => [c.id, "KEEP" as Choice])));
    const [target, setTarget] = useState<Record<string, string>>({});
    const [moved, setMoved] = useState<Set<string>>(new Set());
    const [isPending, startTransition] = useTransition();
    const pending = collisions.filter((c) => !moved.has(c.id));

    const move = (c: PlanCollision) => {
        const to = target[c.id];
        if (!to) return void notify.error("Wybierz barbera.");
        startTransition(async () => {
            const res = await reassignReservationAction(c.id, to);
            if (res.error) return void notify.error(res.error);
            setMoved((prev) => new Set(prev).add(c.id));
            notify.success(`${c.clientName}: wizyta przeniesiona.`);
            onMoved();
        });
    };

    const confirm = () => {
        const unresolved = pending.filter((c) => choice[c.id] === "MOVE");
        if (unresolved.length) return void notify.error("Przenieś zaznaczone wizyty albo wybierz inną opcję.");
        onResolved(Object.fromEntries(pending.map((c) => [c.id, choice[c.id] as CollisionResolution])));
    };

    return (
        <Modal isOpen onClose={onClose} title="Wizyty poza nowym grafikiem" icon={<AlertTriangle className="w-5 h-5 text-warning" aria-hidden />} size="lg" accentBorder="warning">
            <div className="space-y-4">
                <p className="text-sm text-on-surface-variant">
                    Grafik nie zostanie zapisany, dopóki nie zdecydujesz o każdej wizycie. „Zostaw” wydłuża zmianę barbera w tym dniu tak, żeby wizyta się zmieściła.
                </p>
                <ul className="space-y-3" data-testid="plan-collisions">
                    {pending.map((c) => (
                        <li key={c.id} className="rounded-2xl border border-surface-container-high bg-surface-input p-3 space-y-2">
                            <p className="text-sm text-on-surface">
                                <strong>{c.clientName}</strong> · {dateFmt(c.date)} {hhmm(c.startMinute)}–{hhmm(c.endMinute)} ·{" "}
                                {barbers.find((b) => b.id === c.barberId)?.name} <span className="text-warning-fg">({PLAN_COLLISION_LABEL[c.reason]})</span>
                            </p>
                            <div role="radiogroup" aria-label={`Decyzja: ${c.clientName}`} className="flex flex-wrap gap-2">
                                {([
                                    ["KEEP", "Zostaw (wydłuż zmianę)"],
                                    ["NOTIFY", "Powiadom klienta"],
                                    ["MOVE", "Przenieś do…"],
                                ] as const).map(([id, label]) => (
                                    <button
                                        key={id}
                                        type="button"
                                        role="radio"
                                        aria-checked={choice[c.id] === id}
                                        onClick={() => setChoice((p) => ({ ...p, [c.id]: id }))}
                                        className={`min-h-11 px-3 rounded-xl text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                            choice[c.id] === id ? "bg-primary text-on-primary border-primary" : "bg-surface-container border-surface-container-high text-on-surface"
                                        }`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            {choice[c.id] === "NOTIFY" && (
                                <p className="text-xs text-on-surface-variant">
                                    Po zapisie klient dostanie e-mail i powiadomienie z wyborem nowego terminu albo odwołania ze zwrotem. Jeśli zadzwonisz i przepiszesz wizytę, link przestanie działać.
                                </p>
                            )}
                            {choice[c.id] === "MOVE" && (
                                <div className="flex flex-wrap items-end gap-2">
                                    <label className="text-xs font-bold text-on-surface">
                                        Barber
                                        <select
                                            value={target[c.id] ?? ""}
                                            onChange={(e) => setTarget((p) => ({ ...p, [c.id]: e.target.value }))}
                                            className="mt-1 min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-3 outline-none focus:border-primary"
                                        >
                                            <option value="">Wybierz…</option>
                                            {barbers.filter((b) => b.id !== c.barberId).map((b) => (
                                                <option key={b.id} value={b.id}>
                                                    {b.name}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <button type="button" disabled={isPending} onClick={() => move(c)} className="inline-flex min-h-11 px-3 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors items-center justify-center">
                                        Przenieś teraz
                                    </button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-xl text-xs font-bold bg-surface-input border border-surface-container-high text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        Wróć do grafiku
                    </button>
                    <button type="button" onClick={confirm} disabled={isPending} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors items-center justify-center">
                        Zapisz grafik z decyzjami
                    </button>
                </div>
            </div>
        </Modal>
    );
}
