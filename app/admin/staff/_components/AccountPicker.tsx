"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { searchAccountsForAccessAction, type AccountSearchItem } from "../actions";

const ROLE_LABEL: Record<AccountSearchItem["role"], string> = { USER: "Klient", STAFF: "Pracownik", ADMIN: "Administrator" };

/**
 * Wybór istniejącego konta: wyszukiwarka z avatarami, po wyborze karta konta z przyciskiem zmiany.
 * @param value - Wybrane konto albo null.
 * @param onChange - Wywoływane po wyborze lub wyczyszczeniu konta.
 * @param label - Etykieta pola.
 */
export function AccountPicker({
    value,
    onChange,
    label = "Konto",
}: {
    value: AccountSearchItem | null;
    onChange: (account: AccountSearchItem | null) => void;
    label?: string;
}) {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<AccountSearchItem[]>([]);

    useEffect(() => {
        if (value) return;
        const t = setTimeout(async () => setResults(await searchAccountsForAccessAction(query)), 250);
        return () => clearTimeout(t);
    }, [query, value]);

    const field =
        "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 pl-9 outline-none focus-visible:ring-2 focus-visible:ring-primary";

    if (value) {
        return (
            <div className="space-y-1">
                <p className="text-xs font-bold text-on-surface">{label}</p>
                <div className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2">
                    <Avatar seed={value.id} src={value.avatarUrl ?? null} name={value.fullName} size="sm" />
                    <span className="min-w-0 flex-1 text-xs">
                        <span className="block font-bold text-on-surface truncate">{value.fullName}</span>
                        <span className="block text-on-surface-variant truncate">
                            {value.email ?? "brak e-maila"} · {ROLE_LABEL[value.role]}
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={() => {
                            setQuery("");
                            onChange(null);
                        }}
                        aria-label="Zmień wybrane konto"
                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <X className="w-4 h-4" aria-hidden />
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            <label className="text-xs font-bold text-on-surface block">
                {label}
                <span className="relative block mt-1">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" aria-hidden />
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Imię, nazwisko lub e-mail" className={field} />
                </span>
            </label>
            {results.length > 0 && (
                <ul className="rounded-xl border border-surface-container-high divide-y divide-surface-container-high max-h-56 overflow-y-auto">
                    {results.map((r) => (
                        <li key={r.id}>
                            <button
                                type="button"
                                onClick={() => {
                                    setResults([]);
                                    onChange(r);
                                }}
                                className="w-full min-h-11 px-3 py-2 flex items-center gap-3 text-left text-xs cursor-pointer text-on-surface hover:bg-surface-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <Avatar seed={r.id} src={r.avatarUrl ?? null} name={r.fullName} size="sm" />
                                <span className="min-w-0">
                                    <span className="font-bold">{r.fullName}</span>
                                    <span className="text-on-surface-variant"> · {r.email ?? "brak e-maila"} · {ROLE_LABEL[r.role]}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
