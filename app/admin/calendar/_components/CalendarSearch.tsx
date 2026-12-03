"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Loader2, Search, X } from "lucide-react";
import { fieldClass } from "@/lib/ui/field-styles";
import type { CalendarSearchHit } from "../actions";

interface CalendarSearchProps {
    onSearch: (query: string) => Promise<CalendarSearchHit[] | null>;
    onPick: (hit: CalendarSearchHit) => void;
}

const STATUS_LABEL: Partial<Record<CalendarSearchHit["status"], string>> = {
    COMPLETED: "zrealizowana",
    CANCELLED: "anulowana",
    NO_SHOW: "no-show",
    PENDING_PAYMENT: "czeka na płatność",
    IN_PROGRESS: "w trakcie",
};

/**
 * Wyszukiwarka w pasku kalendarza: imię i nazwisko, telefon albo e-mail.
 * Wynik to lista wizyt; kliknięcie przenosi do dnia wizyty i otwiera jej kartę.
 */
export function CalendarSearch({ onSearch, onPick }: CalendarSearchProps) {
    const [query, setQuery] = useState("");
    const [hits, setHits] = useState<CalendarSearchHit[] | null>(null);
    const [isSearching, setIsSearching] = useState(false);
    const listId = useId();
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (hits === null) return;
        const onDown = (e: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(e.target as Node)) setHits(null);
        };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [hits]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!query.trim() || isSearching) return;
        setIsSearching(true);
        try {
            const res = await onSearch(query.trim());
            setHits(res);
        } finally {
            setIsSearching(false);
        }
    };

    const pick = (hit: CalendarSearchHit) => {
        setHits(null);
        onPick(hit);
    };

    return (
        <div ref={rootRef} className="relative flex-1 min-w-0">
            <form onSubmit={submit} role="search" aria-label="Szukaj wizyty klienta" className="relative">
                <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Escape" && hits !== null) {
                            e.stopPropagation();
                            setHits(null);
                        }
                    }}
                    placeholder="Klient: imię, telefon lub e-mail"
                    aria-label="Szukaj klienta po imieniu i nazwisku, telefonie lub e-mailu"
                    aria-controls={hits !== null ? listId : undefined}
                    className={fieldClass({ padding: "pl-9 pr-9" })}
                    data-testid="calendar-search-input"
                />
                {isSearching && (
                    <Loader2 className="w-4 h-4 animate-spin text-primary absolute right-3 top-1/2 -translate-y-1/2" aria-label="Szukanie" />
                )}
            </form>
            {hits !== null && (
                <div
                    id={listId}
                    className="absolute z-40 left-0 right-0 mt-1 max-h-80 overflow-y-auto custom-scrollbar rounded-xl border border-surface-container-high bg-surface-container shadow-2xl"
                    data-testid="calendar-search-results"
                >
                    <div className="flex items-center justify-between px-3 py-2 border-b border-surface-container-high">
                        <span className="text-xs font-bold text-on-surface-variant">
                            {hits.length === 0 ? "Brak wizyt dla tego klienta" : `Wizyty (${hits.length})`}
                        </span>
                        <button
                            type="button"
                            onClick={() => setHits(null)}
                            aria-label="Zamknij wyniki"
                            className="inline-flex items-center justify-center w-11 h-11 -m-2 rounded-lg text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <X className="w-4 h-4" aria-hidden />
                        </button>
                    </div>
                    <ul className="py-1">
                        {hits.map((h) => (
                            <li key={h.reservationId}>
                                <button
                                    type="button"
                                    onClick={() => pick(h)}
                                    className="w-full min-h-11 px-3 py-2 text-left flex items-center gap-3 hover:bg-surface-container-high focus-visible:outline-none focus-visible:bg-surface-container-high"
                                    data-testid="calendar-search-hit"
                                >
                                    <span className="tabular-nums text-xs font-bold text-primary shrink-0 w-24">
                                        {h.date.slice(8, 10)}.{h.date.slice(5, 7)} {h.time}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold text-on-surface truncate">{h.clientName}</span>
                                        <span className="block text-xs text-on-surface-variant truncate">
                                            {h.barberName} · {h.clientPhone}
                                            {STATUS_LABEL[h.status] ? ` · ${STATUS_LABEL[h.status]}` : ""}
                                        </span>
                                    </span>
                                    {h.isPast && (h.status === "CONFIRMED" || h.status === "IN_PROGRESS") ? (
                                        <AlertTriangle className="w-4 h-4 text-danger-fg shrink-0" aria-label="Nierozliczona" />
                                    ) : h.isPast ? (
                                        <span className="text-xs text-on-surface-variant shrink-0">minęła</span>
                                    ) : null}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
