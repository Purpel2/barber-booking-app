"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, MessageSquareQuote } from "lucide-react";
import { splitTemplatesForRating, type ReviewReplyTemplateItem } from "@/lib/cms/review-reply-templates";

/**
 * Przycisk „Wstaw formułkę” przy opinii: menu z formułkami pasującymi do oceny, a pod nimi „Pozostałe”.
 * Wybrana formułka trafia do pola odpowiedzi, gdzie można ją dalej edytować przed zapisem.
 * @param templates - Wszystkie formułki salonu.
 * @param rating - Ocena opinii.
 * @param onPick - Wstawienie treści wybranej formułki.
 */
export function ReplyTemplatePicker({ templates, rating, onPick }: { templates: ReviewReplyTemplateItem[]; rating: number; onPick: (t: ReviewReplyTemplateItem) => void }) {
    const [open, setOpen] = useState(false);
    const [showOther, setShowOther] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const menuId = useId();
    const { matching, other } = splitTemplatesForRating(templates, rating);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent | TouchEvent) => {
            if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("touchstart", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("touchstart", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (templates.length === 0) return null;

    const pick = (t: ReviewReplyTemplateItem) => {
        onPick(t);
        setOpen(false);
        setShowOther(false);
    };

    const item = (t: ReviewReplyTemplateItem) => (
        <li key={t.id}>
            <button
                type="button"
                role="menuitem"
                onClick={() => pick(t)}
                className="w-full text-left min-h-11 px-3 py-2 rounded-xl hover:bg-surface-container-high focus-visible:outline-none focus-visible:bg-surface-container-high cursor-pointer"
            >
                <span className="block text-xs font-bold text-on-surface">{t.label}</span>
                <span className="block text-xs text-on-surface-variant line-clamp-1">{t.text}</span>
            </button>
        </li>
    );

    return (
        <div ref={rootRef} className="relative">
            <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={menuId}
                onClick={() => setOpen((v) => !v)}
                className="min-h-11 px-3 rounded-xl border border-surface-container-high bg-surface-input text-xs font-bold text-on-surface inline-flex items-center gap-1.5 hover:border-primary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                <MessageSquareQuote className="w-4 h-4 text-primary" aria-hidden />
                Wstaw formułkę
                <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {open && (
                <div
                    id={menuId}
                    role="menu"
                    className="absolute left-0 top-full mt-1 z-30 w-[min(22rem,calc(100vw-3rem))] max-h-80 overflow-y-auto rounded-2xl border border-surface-container-high bg-surface-container shadow-2xl p-1.5"
                >
                    {matching.length > 0 ? (
                        <ul>{matching.map(item)}</ul>
                    ) : (
                        <p className="px-3 py-2 text-xs text-on-surface-variant">Brak formułek dla oceny {rating}.</p>
                    )}
                    {other.length > 0 &&
                        (showOther ? (
                            <>
                                <p className="px-3 pt-2 pb-1 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Pozostałe</p>
                                <ul>{other.map(item)}</ul>
                            </>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setShowOther(true)}
                                className="w-full min-h-11 px-3 rounded-xl text-left text-xs font-semibold text-primary hover:bg-surface-container-high cursor-pointer focus-visible:outline-none focus-visible:bg-surface-container-high"
                            >
                                Pokaż pozostałe ({other.length})
                            </button>
                        ))}
                </div>
            )}
        </div>
    );
}
