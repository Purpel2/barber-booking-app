"use client";

import React, { useState } from "react";
import { Card, Modal, FieldLabel, Input } from "@/app/admin/_kit/ui";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { notify } from "@/lib/ui/notify";
import {
    Ban,
    Plus,
    Trash2,
    Wrench,
    Palmtree,
} from "lucide-react";
import type { SalonRulesConfig, BlockedTimeSlot, SalonHoliday, BlockCategory } from "@/lib/salon-rules";

interface BlocksSectionProps {
    rules: SalonRulesConfig;
    onUpdateRules: (newRules: SalonRulesConfig) => Promise<void>;
}

/** Sekcja ustawień „Dni wolne i blokady”: święta salonu i blokady czasu z dodawaniem i usuwaniem. */
export function BlocksSection({ rules, onUpdateRules }: BlocksSectionProps) {
    const [isAddBlockModalOpen, setIsAddBlockModalOpen] = useState(false);
    const [isAddHolidayModalOpen, setIsAddHolidayModalOpen] = useState(false);
    const [itemToDelete, setItemToDelete] = useState<{ type: "block" | "holiday"; id: string; name: string } | null>(null);

    const [holidayDate, setHolidayDate] = useState(new Date().toISOString().slice(0, 10));
    const [holidayName, setHolidayName] = useState("Święto / Dzień Wolny");

    const [blockDate, setBlockDate] = useState(new Date().toISOString().slice(0, 10));
    const [blockStart, setBlockStart] = useState("12:00");
    const [blockEnd, setBlockEnd] = useState("13:00");
    const [blockReason, setBlockReason] = useState("Przerwa techniczna / serwis");

    const handleAddHoliday = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!holidayDate || !holidayName.trim()) {
            notify.error("Podaj datę i nazwę dnia wolnego.");
            return;
        }

        const newHoliday: SalonHoliday = {
            id: `hol-${Date.now()}`,
            date: holidayDate,
            name: holidayName.trim(),
            isClosed: true,
        };

        const updatedHolidays = [...rules.holidays.filter((h) => h.date !== holidayDate), newHoliday].sort((a, b) =>
            a.date.localeCompare(b.date)
        );

        await onUpdateRules({
            ...rules,
            holidays: updatedHolidays,
        });

        setIsAddHolidayModalOpen(false);
        setHolidayName("Święto / Dzień Wolny");
        notify.success("Dzień wolny został dodany do kalendarza salonu!");
    };

    const handleAddBlock = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!blockDate || !blockReason.trim()) {
            notify.error("Wypełnij wymagane pola blokady.");
            return;
        }

        const [startH, startM] = blockStart.split(":").map(Number);
        const [endH, endM] = blockEnd.split(":").map(Number);
        const startMin = startH * 60 + startM;
        const endMin = endH * 60 + endM;

        if (startMin >= endMin) {
            notify.error("Godzina zakończenia musi być późniejsza niż godzina rozpoczęcia.");
            return;
        }

        const newSlot: BlockedTimeSlot = {
            id: `block-${Date.now()}`,
            startDate: blockDate,
            specificDate: blockDate,
            endDate: blockDate,
            startMinute: startMin,
            endMinute: endMin,
            reason: blockReason.trim(),
            category: "TECHNICAL" satisfies BlockCategory,
            isActive: true,
        };

        const updatedBlocks = [newSlot, ...rules.blockedSlots];

        await onUpdateRules({
            ...rules,
            blockedSlots: updatedBlocks,
        });

        setIsAddBlockModalOpen(false);
        notify.success("Blokada okna czasowego została zapisana.");
    };

    const handleConfirmDelete = async () => {
        if (!itemToDelete) return;

        if (itemToDelete.type === "holiday") {
            const updatedHolidays = rules.holidays.filter((h) => h.date !== itemToDelete.id);
            await onUpdateRules({ ...rules, holidays: updatedHolidays });
            notify.success(`Dzień wolny "${itemToDelete.name}" został usunięty.`);
        } else {
            const updatedBlocks = rules.blockedSlots.filter((b) => b.id !== itemToDelete.id);
            await onUpdateRules({ ...rules, blockedSlots: updatedBlocks });
            notify.success(`Blokada "${itemToDelete.name}" została usunięta.`);
        }

        setItemToDelete(null);
    };

    return (
        <div className="space-y-6">
            <Card variant="default" padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                            <Palmtree className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                            <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                                Dni Wolne i Święta Salonu ({rules.holidays.length})
                            </h2>
                            <span className="text-xs text-on-surface-variant">
                                Dni, w których cały salon jest zamknięty dla klientów
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => setIsAddHolidayModalOpen(true)}
                        className="min-h-11 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold flex items-center gap-1.5 transition-[color,background-color,border-color,transform,scale,translate] cursor-pointer shadow-md shadow-primary/20"
                    >
                        <Plus className="w-4 h-4" />
                        <span>Dodaj Dzień Wolny</span>
                    </button>
                </div>

                {rules.holidays.length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-6 text-center">
                        Brak zdefiniowanych dni wolnych. Salon pracuje zgodnie ze stałym grafikiem.
                    </p>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {rules.holidays.map((h) => (
                            <div
                                key={h.date}
                                className="p-3.5 rounded-xl bg-surface-container-high/50 border border-surface-container-high flex items-center justify-between gap-3"
                            >
                                <div>
                                    <div className="tabular-nums font-bold text-xs text-primary">
                                        {h.date}
                                    </div>
                                    <div className="text-xs font-semibold text-on-surface mt-0.5">
                                        {h.name}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setItemToDelete({
                                            type: "holiday",
                                            id: h.date,
                                            name: `${h.name} (${h.date})`,
                                        })
                                    }
                                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg hover:bg-danger-bg transition-colors cursor-pointer"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            <Card variant="default" padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                            <Ban className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                            <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                                Blokady Okien Czasowych ({rules.blockedSlots.length})
                            </h2>
                            <span className="text-xs text-on-surface-variant">
                                Przerwy techniczne, szkolenia i nieobecności barberów
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => setIsAddBlockModalOpen(true)}
                        className="min-h-11 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold flex items-center gap-1.5 transition-[color,background-color,border-color,transform,scale,translate] cursor-pointer shadow-md shadow-primary/20"
                    >
                        <Plus className="w-4 h-4" />
                        <span>Dodaj Blokadę</span>
                    </button>
                </div>

                {rules.blockedSlots.length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-6 text-center">
                        Brak zarejestrowanych blokad terminów.
                    </p>
                ) : (
                    <div className="space-y-2.5">
                        {rules.blockedSlots.map((slot) => {
                            const startH = Math.floor(slot.startMinute / 60)
                                .toString()
                                .padStart(2, "0");
                            const startM = (slot.startMinute % 60).toString().padStart(2, "0");
                            const endH = Math.floor(slot.endMinute / 60)
                                .toString()
                                .padStart(2, "0");
                            const endM = (slot.endMinute % 60).toString().padStart(2, "0");

                            return (
                                <div
                                    key={slot.id}
                                    className="p-3.5 rounded-xl bg-surface-container-high/50 border border-surface-container-high flex items-center justify-between gap-4"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="p-2 rounded-lg bg-surface-container-high text-primary shrink-0">
                                            <Wrench className="w-4 h-4 text-primary" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold text-on-surface truncate">
                                                {slot.reason}
                                            </div>
                                            <div className="text-xs text-on-surface-variant flex items-center gap-2 mt-0.5">
                                                <span className="tabular-nums text-primary font-bold">
                                                    {slot.startDate || slot.specificDate || "Termin cykliczny"}
                                                </span>
                                                <span>•</span>
                                                <span className="tabular-nums">
                                                    {startH}:{startM} – {endH}:{endM}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            setItemToDelete({
                                                type: "block",
                                                id: slot.id,
                                                name: `${slot.reason} (${slot.startDate || slot.specificDate || ""})`,
                                            })
                                        }
                                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg hover:bg-danger-bg transition-colors cursor-pointer shrink-0"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>

            <Modal
                isOpen={isAddHolidayModalOpen}
                onClose={() => setIsAddHolidayModalOpen(false)}
                title="Dodaj Dzień Wolny w Salonie"
                description="Całodniowe zamknięcie salonu (np. Boże Ciało, Nowy Rok)"
                size="md"
            >
                <form onSubmit={handleAddHoliday} className="space-y-4">
                    <div>
                        <FieldLabel htmlFor="hDate" label="Data Dnia Wolnego" required />
                        <Input
                            id="hDate"
                            type="date"
                            value={holidayDate}
                            onChange={(e) => setHolidayDate(e.target.value)}
                            required
                        />
                    </div>

                    <div>
                        <FieldLabel htmlFor="hName" label="Nazwa / Powód Wolnego" required />
                        <Input
                            id="hName"
                            value={holidayName}
                            onChange={(e) => setHolidayName(e.target.value)}
                            placeholder="np. Święto Niepodległości"
                            required
                        />
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t border-surface-container-high/60">
                        <button
                            type="button"
                            onClick={() => setIsAddHolidayModalOpen(false)}
                            className="min-h-11 px-4 py-2 text-xs text-on-surface-variant hover:text-on-surface cursor-pointer"
                        >
                            Anuluj
                        </button>
                        <button
                            type="submit"
                            className="inline-flex min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold cursor-pointer shadow-md transition-colors items-center justify-center"
                        >
                            Zapisz Dzień Wolny
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={isAddBlockModalOpen}
                onClose={() => setIsAddBlockModalOpen(false)}
                title="Zablokuj Okno Czasowe w Salonie"
                description="Wyłączenie rezerwacji na określony przedział godzinowy"
                size="md"
            >
                <form onSubmit={handleAddBlock} className="space-y-4">
                    <div>
                        <FieldLabel htmlFor="bDate" label="Data Blokady" required />
                        <Input
                            id="bDate"
                            type="date"
                            value={blockDate}
                            onChange={(e) => setBlockDate(e.target.value)}
                            required
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <FieldLabel htmlFor="bStart" label="Od godziny" required />
                            <Input
                                id="bStart"
                                type="time"
                                value={blockStart}
                                onChange={(e) => setBlockStart(e.target.value)}
                                required
                            />
                        </div>
                        <div>
                            <FieldLabel htmlFor="bEnd" label="Do godziny" required />
                            <Input
                                id="bEnd"
                                type="time"
                                value={blockEnd}
                                onChange={(e) => setBlockEnd(e.target.value)}
                                required
                            />
                        </div>
                    </div>

                    <div>
                        <FieldLabel htmlFor="bReason" label="Powód Blokady" required />
                        <Input
                            id="bReason"
                            value={blockReason}
                            onChange={(e) => setBlockReason(e.target.value)}
                            placeholder="np. Przerwa techniczna, szkolenie"
                            required
                        />
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t border-surface-container-high/60">
                        <button
                            type="button"
                            onClick={() => setIsAddBlockModalOpen(false)}
                            className="min-h-11 px-4 py-2 text-xs text-on-surface-variant hover:text-on-surface cursor-pointer"
                        >
                            Anuluj
                        </button>
                        <button
                            type="submit"
                            className="inline-flex min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold cursor-pointer shadow-md transition-colors items-center justify-center"
                        >
                            Zatwierdź Blokadę
                        </button>
                    </div>
                </form>
            </Modal>

            <ConfirmDestructive
                isOpen={Boolean(itemToDelete)}
                title="Potwierdzenie Usunięcia"
                description={`Czy na pewno chcesz bezpowrotnie usunąć wpis "${itemToDelete?.name}"?`}
                confirmLabel="Usuń wpis"
                onConfirm={handleConfirmDelete}
                onCancel={() => setItemToDelete(null)}
            />
        </div>
    );
}
