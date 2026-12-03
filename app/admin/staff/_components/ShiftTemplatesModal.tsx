"use client";

import { useState, useTransition } from "react";
import { Archive, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import { COLOR_PRESETS } from "@/lib/ui/color-presets";
import { hhmm, parseHHMM } from "@/lib/staff/month-plan";
import { archiveShiftTemplateAction, saveShiftTemplateAction, type ShiftTemplateItem } from "../month-plan-actions";

const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl px-3 outline-none";
const btn = "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

interface Draft {
    id?: string;
    name: string;
    shortLabel: string;
    start: string;
    end: string;
    breaks: { start: string; end: string; name: string }[];
    color: string;
}

const toDraft = (t?: ShiftTemplateItem): Draft =>
    t
        ? { id: t.id, name: t.name, shortLabel: t.shortLabel, start: hhmm(t.startMinute), end: hhmm(t.endMinute), breaks: t.breaks.map((b) => ({ start: hhmm(b.startMinute), end: hhmm(b.endMinute), name: b.name })), color: t.color }
        : { name: "", shortLabel: "", start: "09:00", end: "17:00", breaks: [], color: COLOR_PRESETS[0].hex };

/** Szablony zmian: nazwa, skrót w komórce, godziny, przerwy, kolor. */
export function ShiftTemplatesModal({ templates, onClose, onChanged }: { templates: ShiftTemplateItem[]; onClose: () => void; onChanged: (next: ShiftTemplateItem[]) => void }) {
    const [list, setList] = useState(templates);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [isPending, startTransition] = useTransition();

    const save = () => {
        if (!draft) return;
        const startMinute = parseHHMM(draft.start);
        const endMinute = parseHHMM(draft.end);
        if (startMinute == null || endMinute == null) return void notify.error("Podaj godziny w formacie GG:MM.");
        const breaks: { startMinute: number; endMinute: number; name: string }[] = [];
        for (const b of draft.breaks) {
            const s = parseHHMM(b.start);
            const e = parseHHMM(b.end);
            if (s == null || e == null || e <= s) return void notify.error("Sprawdź godziny przerwy.");
            breaks.push({ startMinute: s, endMinute: e, name: b.name.trim() || "Przerwa" });
        }
        startTransition(async () => {
            const res = await saveShiftTemplateAction({ id: draft.id, name: draft.name, shortLabel: draft.shortLabel, startMinute, endMinute, breaks, color: draft.color });
            if (res.error || !res.template) return void notify.error(res.error ?? "Nie udało się zapisać szablonu.");
            const next = draft.id ? list.map((t) => (t.id === draft.id ? res.template! : t)) : [...list, res.template];
            setList(next);
            onChanged(next);
            setDraft(null);
            notify.success("Szablon zapisany. Dni już zapisane w grafiku zachowują swoje godziny.");
        });
    };

    const archive = (t: ShiftTemplateItem) =>
        startTransition(async () => {
            const res = await archiveShiftTemplateAction(t.id);
            if (res.error) return void notify.error(res.error);
            const next = list.filter((x) => x.id !== t.id);
            setList(next);
            onChanged(next);
        });

    return (
        <Modal isOpen onClose={onClose} title="Szablony zmian" size="lg" guardUnsavedChanges isDirty={draft ? true : undefined}>
            <div className="space-y-4">
                <ul className="space-y-2" aria-label="Szablony zmian">
                    {list.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-surface-container-high bg-surface-input p-3">
                            <span className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-background shrink-0" style={{ backgroundColor: t.color }} aria-hidden>
                                {t.shortLabel}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-bold text-on-surface">{t.name}</span>
                                <span className="block text-xs text-on-surface-variant tabular-nums">
                                    {hhmm(t.startMinute)}–{hhmm(t.endMinute)}
                                    {t.breaks.length ? ` · przerwa ${t.breaks.map((b) => `${hhmm(b.startMinute)}–${hhmm(b.endMinute)}`).join(", ")}` : " · bez przerwy"}
                                </span>
                            </span>
                            <button type="button" onClick={() => setDraft(toDraft(t))} className={`${btn} bg-surface-container border border-surface-container-high text-on-surface`}>
                                Edytuj
                            </button>
                            <button type="button" onClick={() => archive(t)} disabled={isPending} className={`${btn} text-on-surface-variant hover:text-on-surface`} aria-label={`Archiwizuj szablon ${t.name}`}>
                                <Archive className="w-4 h-4" aria-hidden />
                            </button>
                        </li>
                    ))}
                </ul>

                {draft ? (
                    <section className="rounded-2xl border border-primary/40 p-4 space-y-3" aria-label={draft.id ? "Edycja szablonu" : "Nowy szablon"}>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <label className="text-xs font-bold text-on-surface col-span-2">
                                Nazwa
                                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={40} className={`${field} mt-1`} />
                            </label>
                            <label className="text-xs font-bold text-on-surface">
                                Skrót
                                <input value={draft.shortLabel} onChange={(e) => setDraft({ ...draft, shortLabel: e.target.value })} maxLength={3} className={`${field} mt-1`} />
                            </label>
                            <div className="text-xs font-bold text-on-surface">
                                Kolor
                                <div className="mt-1 flex flex-wrap gap-1" role="radiogroup" aria-label="Kolor szablonu">
                                    {COLOR_PRESETS.slice(0, 8).map((c) => (
                                        <button
                                            key={c.hex}
                                            type="button"
                                            role="radio"
                                            aria-checked={draft.color === c.hex}
                                            aria-label={c.name}
                                            onClick={() => setDraft({ ...draft, color: c.hex })}
                                            className={`w-6 h-6 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${draft.color === c.hex ? "ring-2 ring-on-surface" : ""}`}
                                            style={{ backgroundColor: c.hex }}
                                        />
                                    ))}
                                </div>
                            </div>
                            <label className="text-xs font-bold text-on-surface">
                                Od
                                <input type="time" step={900} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} className={`${field} mt-1 tabular-nums`} />
                            </label>
                            <label className="text-xs font-bold text-on-surface">
                                Do
                                <input type="time" step={900} value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} className={`${field} mt-1 tabular-nums`} />
                            </label>
                        </div>
                        <fieldset className="space-y-2">
                            <legend className="text-xs font-bold text-on-surface">Przerwy</legend>
                            {draft.breaks.map((b, i) => (
                                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
                                    <input aria-label="Przerwa od" type="time" step={300} value={b.start} onChange={(e) => setDraft({ ...draft, breaks: draft.breaks.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} className={field} />
                                    <input aria-label="Przerwa do" type="time" step={300} value={b.end} onChange={(e) => setDraft({ ...draft, breaks: draft.breaks.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} className={field} />
                                    <input aria-label="Nazwa przerwy" value={b.name} onChange={(e) => setDraft({ ...draft, breaks: draft.breaks.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} className={field} />
                                    <button type="button" onClick={() => setDraft({ ...draft, breaks: draft.breaks.filter((_, j) => j !== i) })} className={`${btn} text-on-surface-variant hover:text-danger`} aria-label="Usuń przerwę">
                                        <Trash2 className="w-4 h-4" aria-hidden />
                                    </button>
                                </div>
                            ))}
                            <button type="button" onClick={() => setDraft({ ...draft, breaks: [...draft.breaks, { start: "12:00", end: "12:30", name: "Przerwa" }] })} className={`${btn} text-primary`}>
                                <Plus className="w-4 h-4" aria-hidden /> Dodaj przerwę
                            </button>
                        </fieldset>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setDraft(null)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                Anuluj
                            </button>
                            <button type="button" onClick={save} disabled={isPending} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                {isPending ? "Zapisywanie…" : "Zapisz szablon"}
                            </button>
                        </div>
                    </section>
                ) : (
                    <button type="button" onClick={() => setDraft(toDraft())} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        <Plus className="w-4 h-4 text-primary" aria-hidden /> Nowy szablon
                    </button>
                )}
            </div>
        </Modal>
    );
}
