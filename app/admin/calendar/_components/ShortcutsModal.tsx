"use client";

import { Modal } from "@/app/admin/_kit/ui";
import { Keyboard } from "lucide-react";

interface ShortcutsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

/** Okno z listą skrótów klawiszowych kalendarza. */
export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
    const shortcuts = [
        { key: "←", desc: "Poprzedni okres (dzień / tydzień / miesiąc)" },
        { key: "→", desc: "Następny okres (dzień / tydzień / miesiąc)" },
        { key: "T", desc: "Przejdź do dzisiejszego dnia (Dziś)" },
        { key: "D", desc: "Przełącz na widok Dzienny" },
        { key: "W", desc: "Przełącz na widok Tygodniowy" },
        { key: "M", desc: "Przełącz na widok Miesięczny" },
        { key: "N", desc: "Nowa wizyta (rezerwacja / telefon)" },
        { key: "K", desc: "Walk-in: przypisz do najbliższego wolnego barbera" },
        { key: "Z", desc: "Zamknięcie zmiany kasowej" },
        { key: "B", desc: "Nowa blokada terminu" },
        { key: "?", desc: "Otwórz pomoc skrótów klawiszowych" },
        { key: "Esc", desc: "Zamknij aktywne okno lub panel boczny" },
    ];

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Skróty Klawiszowe Kalendarza"
            icon={<Keyboard className="w-5 h-5 text-primary" />}
            size="md"
        >
            <div className="flex flex-col gap-2.5">
                {shortcuts.map((s) => (
                    <div
                        key={s.key}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-high/40 border border-surface-container-high/60"
                    >
                        <span className="text-xs text-on-surface font-medium">{s.desc}</span>
                        <kbd className="px-2.5 py-1 rounded-lg bg-surface-container-lowest border border-surface-container-high text-primary font-mono font-bold text-xs shadow-xs">
                            {s.key}
                        </kbd>
                    </div>
                ))}
            </div>

            <div className="flex justify-end pt-4 mt-2 border-t border-surface-container-high/60">
                <button
                    type="button"
                    onClick={onClose}
                    className="min-h-11 px-4 py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-colors cursor-pointer"
                >
                    Rozumiem, zamknij
                </button>
            </div>
        </Modal>
    );
}
