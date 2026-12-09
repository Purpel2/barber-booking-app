"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { Modal } from "@/app/admin/_kit/ui";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { createFaqItem, deleteFaqItem, saveFaqOrderAction, updateFaqItem, type AdminFaqItem } from "../actions";

/** FAQ jako jedna lista: przeciągnij (mysz) lub strzałki (klawiatura / dotyk), edycja w modalu. */
export function FaqPanel({ initialItems }: { initialItems: AdminFaqItem[] }) {
    const [items, setItems] = useState([...initialItems].sort((a, b) => a.order - b.order));
    const [editing, setEditing] = useState<AdminFaqItem | "new" | null>(null);
    const [question, setQuestion] = useState("");
    const [answer, setAnswer] = useState("");
    const [toDelete, setToDelete] = useState<AdminFaqItem | null>(null);
    const [dragId, setDragId] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const persistOrder = (next: AdminFaqItem[]) => {
        const prev = items;
        setItems(next);
        startTransition(async () => {
            const res = await saveFaqOrderAction(next.map((i) => i.id));
            if (res.error) {
                notify.error(res.error);
                setItems(prev);
            }
        });
    };

    const move = (index: number, delta: number) => {
        const target = index + delta;
        if (target < 0 || target >= items.length) return;
        const next = [...items];
        [next[index], next[target]] = [next[target], next[index]];
        persistOrder(next);
    };

    const onDrop = (targetId: string) => {
        if (!dragId || dragId === targetId) return;
        const next = items.filter((i) => i.id !== dragId);
        const at = next.findIndex((i) => i.id === targetId);
        next.splice(at, 0, items.find((i) => i.id === dragId)!);
        setDragId(null);
        persistOrder(next);
    };

    const openEditor = (item: AdminFaqItem | "new") => {
        setEditing(item);
        setQuestion(item === "new" ? "" : item.question);
        setAnswer(item === "new" ? "" : item.answer);
    };

    const save = () =>
        startTransition(async () => {
            if (editing === "new") {
                const res = await createFaqItem({ question, answer, order: items.length, isPublished: true });
                if (res.error || !res.item) return void notify.error(res.error ?? "Nie udało się dodać pytania.");
                const created = res.item;
                setItems((prev) => [...prev, { ...created, createdAt: String(created.createdAt), updatedAt: String(created.updatedAt) }]);
            } else if (editing) {
                const res = await updateFaqItem(editing.id, { question, answer });
                if (res.error) return void notify.error(res.error);
                setItems((prev) => prev.map((i) => (i.id === editing.id ? { ...i, question, answer } : i)));
            }
            setEditing(null);
        });

    const togglePublished = (item: AdminFaqItem) =>
        startTransition(async () => {
            const res = await updateFaqItem(item.id, { isPublished: !item.isPublished });
            if (res.error) return void notify.error(res.error);
            setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, isPublished: !i.isPublished } : i)));
        });

    const confirmDelete = async () => {
        if (!toDelete) return;
        const res = await deleteFaqItem(toDelete.id);
        if (res.error) notify.error(res.error);
        else setItems((prev) => prev.filter((i) => i.id !== toDelete.id));
        setToDelete(null);
    };

    const iconBtn = "min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const field = "w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl p-3 outline-none";

    return (
        <section className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-on-surface-variant">
                    {items.filter((i) => i.isPublished).length} opublikowanych · kolejność jak na stronie Kontakt
                </p>
                <button type="button" onClick={() => openEditor("new")} className="min-h-11 px-3 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                    <Plus className="w-4 h-4" aria-hidden /> Dodaj pytanie
                </button>
            </div>
            <ol className="space-y-2">
                {items.map((item, index) => (
                    <li
                        key={item.id}
                        draggable
                        onDragStart={() => setDragId(item.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => onDrop(item.id)}
                        className={`flex items-start gap-2 rounded-2xl border bg-surface-container p-2 pr-3 min-w-0 ${dragId === item.id ? "border-primary opacity-60" : "border-surface-container-high"} ${item.isPublished ? "" : "opacity-60"}`}
                    >
                        <span className="min-h-11 min-w-8 flex items-center justify-center text-on-surface-variant cursor-grab" aria-hidden>
                            <GripVertical className="w-4 h-4" />
                        </span>
                        <div className="flex-1 min-w-0 py-2">
                            <p className="text-sm font-bold text-on-surface">{item.question}</p>
                            <p className="text-xs text-on-surface-variant line-clamp-2 mt-0.5">{item.answer}</p>
                        </div>
                        <div className="flex items-center shrink-0">
                            <button type="button" onClick={() => move(index, -1)} disabled={index === 0 || isPending} className={iconBtn} aria-label={`Przesuń wyżej: ${item.question}`}>
                                <ArrowUp className="w-4 h-4" aria-hidden />
                            </button>
                            <button type="button" onClick={() => move(index, 1)} disabled={index === items.length - 1 || isPending} className={iconBtn} aria-label={`Przesuń niżej: ${item.question}`}>
                                <ArrowDown className="w-4 h-4" aria-hidden />
                            </button>
                            <button type="button" onClick={() => togglePublished(item)} className={iconBtn} aria-label={item.isPublished ? "Ukryj" : "Opublikuj"}>
                                {item.isPublished ? <Eye className="w-4 h-4" aria-hidden /> : <EyeOff className="w-4 h-4" aria-hidden />}
                            </button>
                            <button type="button" onClick={() => openEditor(item)} className={iconBtn} aria-label="Edytuj">
                                <Pencil className="w-4 h-4" aria-hidden />
                            </button>
                            <button type="button" onClick={() => setToDelete(item)} className={`${iconBtn} hover:text-danger`} aria-label="Usuń">
                                <Trash2 className="w-4 h-4" aria-hidden />
                            </button>
                        </div>
                    </li>
                ))}
            </ol>

            {editing && (
                <Modal guardUnsavedChanges
                    isOpen
                    onClose={() => setEditing(null)}
                    title={editing === "new" ? "Nowe pytanie" : "Edycja pytania"}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2 w-full">
                            <button type="button" onClick={() => setEditing(null)} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">
                                Anuluj
                            </button>
                            <button type="button" onClick={save} disabled={isPending || question.trim().length < 5 || answer.trim().length < 5} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">
                                Zapisz
                            </button>
                        </div>
                    }
                >
                    <div className="space-y-3">
                        <label className="block text-xs font-bold text-on-surface">
                            Pytanie
                            <input value={question} onChange={(e) => setQuestion(e.target.value)} className={`${field} mt-1 min-h-11`} />
                        </label>
                        <label className="block text-xs font-bold text-on-surface">
                            Odpowiedź
                            <textarea rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} className={`${field} mt-1`} />
                        </label>
                    </div>
                </Modal>
            )}

            <ConfirmDestructive
                isOpen={Boolean(toDelete)}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Usuń pytanie"
                description={`„${toDelete?.question ?? ""}” zniknie ze strony Kontakt.`}
                confirmButtonText="Usuń"
                isDestructive
            />
        </section>
    );
}
