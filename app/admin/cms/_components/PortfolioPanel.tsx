"use client";

import { useMemo, useState, useTransition } from "react";
import Image from "next/image";
import { Eye, EyeOff, Trash2, Upload } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { Avatar } from "@/lib/ui/Avatar";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { Modal } from "@/app/admin/_kit/ui";
import { deletePortfolioItemAction, setPortfolioStatusAction, type AdminPortfolioItem } from "../portfolio-actions";
import { btnDanger } from "@/lib/ui/buttons";

type Filter = "DRAFT" | "PUBLISHED" | "ALL";
const btn =
    "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

/**
 * Moderacja portfolio: zdjęcia od barberów (szkice) do publikacji na /portfolio.
 * Publikacja powiadamia barbera; odrzucenie szkicu może mieć powód.
 */
export function PortfolioPanel({ initialItems }: { initialItems: AdminPortfolioItem[] }) {
    const [items, setItems] = useState(initialItems);
    const [filter, setFilter] = useState<Filter>(initialItems.some((i) => i.status === "DRAFT") ? "DRAFT" : "ALL");
    const [removing, setRemoving] = useState<AdminPortfolioItem | null>(null);
    const [reason, setReason] = useState("");
    const [isPending, startTransition] = useTransition();

    const counts = useMemo(
        () => ({ DRAFT: items.filter((i) => i.status === "DRAFT").length, PUBLISHED: items.filter((i) => i.status === "PUBLISHED").length, ALL: items.length }),
        [items]
    );
    const visible = filter === "ALL" ? items : items.filter((i) => i.status === filter);

    const setStatus = (item: AdminPortfolioItem, status: AdminPortfolioItem["status"]) =>
        startTransition(async () => {
            const res = await setPortfolioStatusAction(item.id, status);
            if (res.error) return void notify.error(res.error);
            setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status } : i)));
            notify.success(status === "PUBLISHED" ? `Opublikowano zdjęcie: ${item.barber.name}.` : "Wycofano z publikacji.");
        });

    const confirmRemove = () => {
        const target = removing;
        if (!target) return;
        startTransition(async () => {
            const res = await deletePortfolioItemAction(target.id, reason);
            if (res.error) return void notify.error(res.error);
            setItems((prev) => prev.filter((i) => i.id !== target.id));
            setRemoving(null);
            setReason("");
            notify.success("Zdjęcie usunięte.");
        });
    };

    return (
        <div className="space-y-4">
            <div role="tablist" aria-label="Status zdjęć" className="flex flex-wrap gap-2">
                {([
                    ["DRAFT", "Do publikacji"],
                    ["PUBLISHED", "Opublikowane"],
                    ["ALL", "Wszystkie"],
                ] as const).map(([id, label]) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={filter === id}
                        onClick={() => setFilter(id)}
                        className={`${btn} ${filter === id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant"}`}
                    >
                        {label} <span className="tabular-nums">({counts[id]})</span>
                    </button>
                ))}
            </div>

            {visible.length === 0 ? (
                <div className="rounded-2xl border border-surface-container-high bg-surface-container p-8 text-center text-sm text-on-surface-variant">
                    {filter === "DRAFT" ? "Brak zdjęć do publikacji. Barberzy dodają je w „Moje portfolio” na stanowisku." : "Brak zdjęć."}
                </div>
            ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3" aria-label="Zdjęcia portfolio">
                    {visible.map((item) => (
                        <li key={item.id} className="rounded-2xl border border-surface-container-high bg-surface-container overflow-hidden flex flex-col" data-testid="cms-portfolio-item">
                            <div className="relative aspect-4/5 bg-surface-container-low">
                                <Image src={item.imageUrl} alt={`Praca: ${item.barber.name}`} fill sizes="(max-width: 640px) 100vw, 25vw" className="object-cover" />
                            </div>
                            <div className="p-3 space-y-3">
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                    <span className="flex items-center gap-2 min-w-0">
                                        <Avatar seed={item.barber.id} src={item.barber.imageUrl} name={item.barber.name} size="sm" />
                                        <span className="text-sm font-bold text-on-surface truncate">{item.barber.name}</span>
                                    </span>
                                    <StatusBadge tone={item.status === "PUBLISHED" ? "success" : "warning"} hideDot>
                                        {item.status === "PUBLISHED" ? "Opublikowane" : "Szkic"}
                                    </StatusBadge>
                                </div>
                                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                                    {item.status === "DRAFT" ? (
                                        <button type="button" disabled={isPending} onClick={() => setStatus(item, "PUBLISHED")} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                            <Upload className="w-4 h-4" aria-hidden /> Opublikuj
                                        </button>
                                    ) : (
                                        <button type="button" disabled={isPending} onClick={() => setStatus(item, "DRAFT")} className={`${btn} border border-surface-container-high text-on-surface hover:bg-surface-container-high`}>
                                            <EyeOff className="w-4 h-4" aria-hidden /> Wycofaj
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        disabled={isPending}
                                        onClick={() => setRemoving(item)}
                                        aria-label={`Usuń zdjęcie: ${item.barber.name}`}
                                        className={`${btn} min-w-11 border border-surface-container-high text-on-surface-variant hover:text-danger-fg hover:bg-danger-bg`}
                                    >
                                        <Trash2 className="w-4 h-4" aria-hidden />
                                    </button>
                                </div>
                                {item.status === "PUBLISHED" && (
                                    <a href="/portfolio" target="_blank" rel="noreferrer" className="text-xs text-primary inline-flex items-center gap-1 hover:underline">
                                        <Eye className="w-3.5 h-3.5" aria-hidden /> Zobacz na stronie
                                    </a>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            <Modal
                isOpen={removing !== null}
                onClose={() => !isPending && setRemoving(null)}
                title={removing?.status === "DRAFT" ? "Odrzucić zdjęcie?" : "Usunąć zdjęcie?"}
                description={removing?.status === "DRAFT" ? "Barber dostanie powiadomienie z powodem (opcjonalnie)." : "Zdjęcie zniknie ze strony /portfolio."}
                size="sm"
                footer={
                    <div className="flex justify-end gap-2 w-full">
                        <button type="button" onClick={() => setRemoving(null)} disabled={isPending} className={`${btn} border border-surface-container-high text-on-surface`}>
                            Anuluj
                        </button>
                        <button type="button" onClick={confirmRemove} disabled={isPending} className={btnDanger()}>
                            Usuń
                        </button>
                    </div>
                }
            >
                {removing?.status === "DRAFT" && (
                    <label className="block text-xs font-bold text-on-surface space-y-1">
                        <span>Powód (opcjonalnie)</span>
                        <input
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            maxLength={300}
                            placeholder="np. nieostre zdjęcie, widać twarz klienta"
                            className="w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        />
                    </label>
                )}
            </Modal>
        </div>
    );
}
