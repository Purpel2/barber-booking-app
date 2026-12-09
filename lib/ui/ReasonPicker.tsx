"use client";

import { Eye } from "lucide-react";
import { OTHER_REASON, REASON_MAX, REASON_MIN, type ReasonValue } from "@/lib/ui/reason";

/**
 * Powód z listy albo „Inne” → pole tekstowe (wymagane, min. 3 znaki).
 * `visibleToClient` – powód trafia do klienta (e-mail / powiadomienie); widoczna informacja przy polu.
 */
export function ReasonPicker({
    id,
    label,
    options,
    value,
    onChange,
    visibleToClient = false,
    optional = false,
}: {
    id: string;
    label: string;
    options: string[];
    value: ReasonValue;
    onChange: (next: ReasonValue) => void;
    visibleToClient?: boolean;
    optional?: boolean;
}) {
    const all = [...options.filter((o) => o !== OTHER_REASON), OTHER_REASON];
    const isOther = value.choice === OTHER_REASON;
    const tooShort = isOther && value.custom.trim().length < REASON_MIN;
    return (
        <fieldset className="space-y-2" data-testid={`reason-${id}`}>
            <legend className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1.5">{label}</legend>
            {visibleToClient && (
                <p className="text-xs text-on-surface-variant inline-flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-primary" aria-hidden /> Powód widzi klient (e-mail i powiadomienie).
                </p>
            )}
            <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
                {all.map((o) => (
                    <button
                        key={o}
                        type="button"
                        role="radio"
                        aria-checked={value.choice === o}
                        onClick={() => onChange({ ...value, choice: optional && value.choice === o ? "" : o })}
                        className={`min-h-11 px-3 rounded-xl text-xs border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            value.choice === o ? "bg-primary/20 border-primary text-primary font-bold" : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant hover:text-on-surface"
                        }`}
                    >
                        {o}
                    </button>
                ))}
            </div>
            {isOther && (
                <div>
                    <label htmlFor={`reason-${id}-custom`} className="sr-only">
                        Własny powód
                    </label>
                    <textarea
                        id={`reason-${id}-custom`}
                        rows={2}
                        maxLength={REASON_MAX}
                        value={value.custom}
                        onChange={(e) => onChange({ ...value, custom: e.target.value })}
                        placeholder="Wpisz powód…"
                        aria-invalid={tooShort}
                        aria-describedby={`reason-${id}-hint`}
                        autoFocus
                        className="w-full bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl px-3 py-2 outline-none"
                    />
                    <p id={`reason-${id}-hint`} className={`text-xs mt-1 ${tooShort ? "text-warning-fg" : "text-on-surface-variant"}`}>
                        {tooShort ? `Wpisz co najmniej ${REASON_MIN} znaki.` : `${value.custom.trim().length}/${REASON_MAX}`}
                    </p>
                </div>
            )}
        </fieldset>
    );
}
