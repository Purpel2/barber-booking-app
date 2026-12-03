"use client";

import { useState, useEffect, useRef } from "react";
import { Plus, Scissors, Ban } from "lucide-react";

interface QuickAddMenuProps {
    onOpenNewAppointment: () => void;
    onOpenBlockSlot: () => void;
}

/** Menu „Dodaj” w kalendarzu: nowa wizyta albo blokada czasu; zamyka się po kliknięciu poza menu. */
export function QuickAddMenu({
    onOpenNewAppointment,
    onOpenBlockSlot,
}: QuickAddMenuProps) {
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        }
        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [isOpen]);

    return (
        <div ref={menuRef} className="fixed bottom-20 right-4 z-40 md:hidden flex flex-col items-end gap-2">
            {isOpen && (
                <div className="flex flex-col gap-2 mb-1 animate-in slide-in-from-bottom-3 fade-in-50 duration-150">
                    <button
                        type="button"
                        onClick={() => {
                            setIsOpen(false);
                            onOpenNewAppointment();
                        }}
                        className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-surface-container border border-surface-container-high text-on-surface shadow-2xl font-bold text-xs cursor-pointer active:scale-95 transition-transform"
                    >
                        <div className="p-1.5 rounded-lg bg-primary text-background">
                            <Scissors className="w-4 h-4" />
                        </div>
                        <span>Nowa Wizyta (Walk-in / Telefon)</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setIsOpen(false);
                            onOpenBlockSlot();
                        }}
                        className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-surface-container border border-surface-container-high text-on-surface shadow-2xl font-bold text-xs cursor-pointer active:scale-95 transition-transform"
                    >
                        <div className="p-1.5 rounded-lg bg-danger-solid text-on-danger">
                            <Ban className="w-4 h-4" />
                        </div>
                        <span>Zablokuj Termin / Fotel</span>
                    </button>
                </div>
            )}

            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={`w-13 h-13 rounded-full flex items-center justify-center shadow-2xl transition-all cursor-pointer active:scale-95 ${isOpen
                        ? "bg-surface-container-highest text-on-surface rotate-45"
                        : "bg-primary text-background shadow-primary/30"
                    }`}
                aria-label="Szybkie dodawanie do kalendarza"
            >
                <Plus className="w-6 h-6 stroke-3" />
            </button>
        </div>
    );
}
