"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { Modal } from "@/app/admin/_kit/ui";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { TEMPLATE_VARIABLES, fillReviewTemplate, type ReviewReplyTemplateItem } from "@/lib/cms/review-reply-templates";
import { createReplyTemplateAction, deleteReplyTemplateAction, saveReplyTemplateOrderAction, updateReplyTemplateAction } from "../reply-template-actions";

const RATINGS = [1, 2, 3, 4, 5] as const;

/** Zakres ocen formułki w czytelnej postaci („4–5”, „3”). */
function ratingRange(t: Pick<ReviewReplyTemplateItem, "minRating" | "maxRating">): string {
    return t.minRating === t.maxRating ? `${t.minRating}` : `${t.minRating}–${t.maxRating}`;
}

/**
 * Zakładka „Formułki”: gotowe odpowiedzi na opinie z zakresem ocen, w którym są proponowane jako pierwsze.
 * Dodawanie, edycja w oknie (ze wstawianiem {imie} / {barber} i podglądem), kolejność strzałkami, usuwanie.
 * @param initialTemplates - Formułki salonu.
 * @param onChange - Aktualna lista po każdej zmianie (dla menu przy opiniach).
 */
export function ReplyTemplatesPanel({ initialTemplates, onChange }: { initialTemplates: ReviewReplyTemplateItem[]; onChange: (next: ReviewReplyTemplateItem[]) => void }) {
    const [items, setItemsState] = useState([...initialTemplates].sort((a, b) => a.order - b.order));
    const [editing, setEditing] = useState<ReviewReplyTemplateItem | "new" | null>(null);
    const [label, setLabel] = useState("");
    const [text, setText] = useState("");
    const [minRating, setMinRating] = useState(4);
    const [maxRating, setMaxRating] = useState(5);
    const [toDelete, setToDelete] = useState<ReviewReplyTemplateItem | null>(null);
    const [isPending, startTransition] = useTransition();
    const textRef = useRef<HTMLTextAreaElement>(null);

    const setItems = (next: ReviewReplyTemplateItem[]) => {
        setItemsState(next);
        onChange(next);
    };

    const openEditor = (item: ReviewReplyTemplateItem | "new") => {
        setEditing(item);
        setLabel(item === "new" ? "" : item.label);
        setText(item === "new" ? "" : item.text);
        setMinRating(item === "new" ? 4 : item.minRating);
        setMaxRating(item === "new" ? 5 : item.maxRating);
    };

    const insertVariable = (token: string) => {
        const el = textRef.current;
        const start = el?.selectionStart ?? text.length;
        const end = el?.selectionEnd ?? text.length;
        setText(text.slice(0, start) + token + text.slice(end));
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(start + token.length, start + token.length);
        });
    };

    const save = () =>
        startTransition(async () => {
            const input = { label, text, minRating, maxRating };
            const res = editing === "new" ? await createReplyTemplateAction(input) : editing ? await updateReplyTemplateAction(editing.id, input) : null;
            if (!res) return;
            if (!res.success) return void notify.error(res.error);
            const saved = res.template;
            setItems(editing === "new" ? [...items, saved] : items.map((i) => (i.id === saved.id ? saved : i)));
            setEditing(null);
            notify.success(editing === "new" ? "Dodano formułkę." : "Zapisano formułkę.");
        });

    const move = (index: number, delta: number) => {
        const target = index + delta;
        if (target < 0 || target >= items.length) return;
        const prev = items;
        const next = [...items];
        [next[index], next[target]] = [next[target], next[index]];
        setItems(next.map((t, order) => ({ ...t, order })));
        startTransition(async () => {
            const res = await saveReplyTemplateOrderAction(next.map((t) => t.id));
            if (!res.success) {
                notify.error(res.error);
                setItems(prev);
            }
        });
    };

    const confirmDelete = async () => {
        if (!toDelete) return;
        const target = toDelete;
        const res = await deleteReplyTemplateAction(target.id);
        setToDelete(null);
        if (!res.success) return void notify.error(res.error);
        setItems(items.filter((i) => i.id !== target.id));
    };

    const iconBtn = "min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const field = "w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl p-3 outline-none";
    const canSave = label.trim().length >= 2 && text.trim().length >= 5 && minRating <= maxRating;

    return (
        <section className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-on-surface-variant max-w-xl">
                    Gotowe odpowiedzi do wstawienia przy opinii. Formułki pasujące do oceny pojawiają się w menu jako pierwsze, a wstawiony tekst można jeszcze zmienić przed zapisem.
                </p>
                <button type="button" onClick={() => openEditor("new")} className="min-h-11 px-3 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                    <Plus className="w-4 h-4" aria-hidden /> Dodaj formułkę
                </button>
            </div>

            {items.length === 0 ? (
                <p className="text-xs text-on-surface-variant text-center py-12 rounded-2xl border border-surface-container-high bg-surface-container">Nie ma jeszcze formułek.</p>
            ) : (
                <ol className="space-y-2">
                    {items.map((item, index) => (
                        <li key={item.id} className="flex items-start gap-2 rounded-2xl border border-surface-container-high bg-surface-container p-2 pl-4 min-w-0">
                            <div className="flex-1 min-w-0 py-2">
                                <p className="text-sm font-bold text-on-surface flex flex-wrap items-center gap-2">
                                    {item.label}
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-container-high text-xs font-semibold text-on-surface-variant">
                                        <Star className="w-3 h-3 text-primary fill-primary" aria-hidden /> {ratingRange(item)}
                                    </span>
                                </p>
                                <p className="text-xs text-on-surface-variant line-clamp-2 mt-0.5">{item.text}</p>
                            </div>
                            <div className="flex items-center shrink-0">
                                <button type="button" onClick={() => move(index, -1)} disabled={index === 0 || isPending} className={iconBtn} aria-label={`Przesuń wyżej: ${item.label}`}>
                                    <ArrowUp className="w-4 h-4" aria-hidden />
                                </button>
                                <button type="button" onClick={() => move(index, 1)} disabled={index === items.length - 1 || isPending} className={iconBtn} aria-label={`Przesuń niżej: ${item.label}`}>
                                    <ArrowDown className="w-4 h-4" aria-hidden />
                                </button>
                                <button type="button" onClick={() => openEditor(item)} className={iconBtn} aria-label={`Edytuj: ${item.label}`}>
                                    <Pencil className="w-4 h-4" aria-hidden />
                                </button>
                                <button type="button" onClick={() => setToDelete(item)} className={`${iconBtn} hover:text-danger`} aria-label={`Usuń: ${item.label}`}>
                                    <Trash2 className="w-4 h-4" aria-hidden />
                                </button>
                            </div>
                        </li>
                    ))}
                </ol>
            )}

            {editing && (
                <Modal
                    guardUnsavedChanges
                    isOpen
                    onClose={() => setEditing(null)}
                    title={editing === "new" ? "Nowa formułka" : "Edycja formułki"}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2 w-full">
                            <button type="button" onClick={() => setEditing(null)} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">
                                Anuluj
                            </button>
                            <button type="button" onClick={save} disabled={isPending || !canSave} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">
                                Zapisz
                            </button>
                        </div>
                    }
                >
                    <div className="space-y-4">
                        <label className="block text-xs font-bold text-on-surface">
                            Nazwa w menu
                            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="np. Podziękowanie" className={`${field} mt-1 min-h-11`} />
                        </label>

                        <fieldset>
                            <legend className="text-xs font-bold text-on-surface">Proponuj przy ocenach</legend>
                            <div className="mt-1 flex items-center gap-2">
                                <select value={minRating} onChange={(e) => setMinRating(Number(e.target.value))} aria-label="Ocena od" className={`${field} min-h-11 w-auto`}>
                                    {RATINGS.map((r) => (
                                        <option key={r} value={r}>
                                            od {r}
                                        </option>
                                    ))}
                                </select>
                                <select value={maxRating} onChange={(e) => setMaxRating(Number(e.target.value))} aria-label="Ocena do" className={`${field} min-h-11 w-auto`}>
                                    {RATINGS.map((r) => (
                                        <option key={r} value={r}>
                                            do {r}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            {minRating > maxRating && <p className="text-xs text-danger mt-1">Ocena „od” nie może być wyższa niż „do”.</p>}
                        </fieldset>

                        <div>
                            <label htmlFor="template-text" className="block text-xs font-bold text-on-surface">
                                Treść
                            </label>
                            <textarea id="template-text" ref={textRef} rows={5} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} className={`${field} mt-1`} />
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-on-surface-variant">Wstaw:</span>
                                {TEMPLATE_VARIABLES.map((v) => (
                                    <button
                                        key={v.token}
                                        type="button"
                                        onClick={() => insertVariable(v.token)}
                                        className="min-h-11 px-3 rounded-xl border border-surface-container-high bg-surface-input text-xs text-on-surface hover:border-primary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        {v.token} <span className="text-on-surface-variant">· {v.description}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {text.trim().length > 0 && (
                            <div className="rounded-xl border border-surface-container-high bg-surface-container-low p-3">
                                <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1">Podgląd</p>
                                <p className="text-sm text-on-surface whitespace-pre-wrap">{fillReviewTemplate(text, { firstName: "Jan", barberName: "Adam" })}</p>
                            </div>
                        )}
                    </div>
                </Modal>
            )}

            <ConfirmDestructive
                isOpen={Boolean(toDelete)}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Usuń formułkę"
                description={`„${toDelete?.label ?? ""}” zniknie z menu przy opiniach. Opublikowane odpowiedzi zostają bez zmian.`}
                confirmButtonText="Usuń"
                isDestructive
            />
        </section>
    );
}
