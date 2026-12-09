"use client";

import { ListOrdered, Phone, Plus } from "lucide-react";
import { Sheet } from "@/lib/ui/Sheet";
import type { DayWaitlistItem } from "../actions";

interface WaitlistSheetProps {
    isOpen: boolean;
    onClose: () => void;
    dateLabel: string;
    entries: DayWaitlistItem[];
    onBook: (entry: DayWaitlistItem) => void;
}

const RANGE_LABEL: Record<string, string> = {
    ALL_DAY: "Cały dzień",
    MORNING: "Rano",
    AFTERNOON: "Po południu",
};

/**
 * Lista oczekujących na wybrany dzień: kto czeka, na kogo, w jakich godzinach.
 * Zwolnienie terminu nadal automatycznie wysyła ofertę (notifyWaitlistOnSlotFreed);
 * panel służy do ręcznego dopasowania przez telefon.
 */
export function WaitlistSheet({ isOpen, onClose, dateLabel, entries, onBook }: WaitlistSheetProps) {
    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            side="right"
            title="Lista oczekujących"
            subtitle={dateLabel}
            icon={<ListOrdered className="w-5 h-5 text-primary" />}
            bodyClassName="space-y-2"
        >
            {entries.length === 0 ? (
                <p className="text-xs text-on-surface-variant">Nikt nie czeka na wolny termin tego dnia.</p>
            ) : (
                <ul className="space-y-2">
                    {entries.map((e) => (
                        <li
                            key={e.id}
                            className="p-3 rounded-2xl border border-surface-container-high bg-surface-container-lowest/60 flex flex-col gap-2"
                        >
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <div className="text-sm font-bold text-on-surface truncate">{e.userName}</div>
                                    <div className="text-xs text-on-surface-variant">
                                        {e.barberId === "any" ? "Dowolny barber" : e.barberName} ·{" "}
                                        {RANGE_LABEL[e.preferredTimeRange] ?? e.preferredTimeRange}
                                    </div>
                                    {e.serviceNames.length > 0 && (
                                        <div className="text-xs text-on-surface-variant truncate">{e.serviceNames.join(", ")}</div>
                                    )}
                                </div>
                                {e.status === "OFFERED" && (
                                    <span className="shrink-0 px-2 py-0.5 rounded-lg text-xs font-bold bg-primary/15 text-primary border border-primary/30">
                                        Oferta wysłana
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                {e.userPhone && (
                                    <a
                                        href={`tel:${e.userPhone.replace(/\s+/g, "")}`}
                                        className="min-h-11 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-bold bg-surface-container-high text-on-surface hover:bg-surface-container-highest transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <Phone className="w-4 h-4" aria-hidden="true" />
                                        {e.userPhone}
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => onBook(e)}
                                    className="min-h-11 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary transition-colors cursor-pointer ml-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <Plus className="w-4 h-4" aria-hidden="true" />
                                    Umów
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </Sheet>
    );
}
