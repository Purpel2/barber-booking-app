"use client";

import { Search, X } from "lucide-react";

interface SettingsSearchProps {
    query: string;
    onQueryChange: (query: string) => void;
}

/** Pole wyszukiwania w ustawieniach salonu. */
export function SettingsSearch({ query, onQueryChange }: SettingsSearchProps) {
    return (
        <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Szukaj w ustawieniach (np. NIP, No-Show, godziny, RODO)..."
                className="w-full pl-10 pr-9 py-2 rounded-xl bg-surface-container border border-surface-container-high focus:border-primary text-on-surface text-xs outline-none transition-colors shadow-sm"
            />
            {query && (
                <button
                    type="button"
                    onClick={() => onQueryChange("")}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                    <X className="w-3.5 h-3.5" />
                </button>
            )}
        </div>
    );
}
