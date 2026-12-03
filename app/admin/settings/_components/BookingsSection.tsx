"use client";

import { useState } from "react";
import { Card, FieldLabel, Input } from "@/app/admin/_kit/ui";
import { Calendar, Clock } from "lucide-react";
import type { OpeningHour } from "@/lib/settings/opening-hours-shared";
import { OpeningHoursEditor } from "./OpeningHoursEditor";

interface BookingsSectionProps {
    data: {
        bookingHorizonDays: number;
        minBookingHoursAhead: number;
        pendingPaymentTimeoutMin: number;
        minCancelHours: number;
        openingHours: OpeningHour[];
        defaultBreakStart: string;
        defaultBreakEnd: string;
    };
    onChange: (field: string, value: string | number) => void;
    onOpeningHoursChange: (next: OpeningHour[]) => void;
}

const PRESET_HORIZONS = [14, 21, 30, 60];

/** Sekcja ustawień rezerwacji: horyzont rezerwacji, wyprzedzenie, zasady odwołań i godziny otwarcia. */
export function BookingsSection({ data, onChange, onOpeningHoursChange }: BookingsSectionProps) {
    const isCustom = !PRESET_HORIZONS.includes(data.bookingHorizonDays);
    const [showCustom, setShowCustom] = useState(isCustom);

    return (
        <div className="space-y-6">
            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <Calendar className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Horyzont i Reguły Rezerwacji
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Określa z jakim wyprzedzeniem klienci mogą rezerwować wizyty
                        </span>
                    </div>
                </div>

                <div className="space-y-5">
                    <div>
                        <FieldLabel
                            label="Maksymalny horyzont rezerwacji (dni w przód)"
                            htmlFor="horizonDays"
                            required
                        />
                        <div className="flex flex-wrap items-center gap-2 mb-3">
                            {PRESET_HORIZONS.map((days) => (
                                <button
                                    key={days}
                                    type="button"
                                    onClick={() => {
                                        setShowCustom(false);
                                        onChange("bookingHorizonDays", days);
                                    }}
                                    className={`min-h-11 px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                        data.bookingHorizonDays === days && !showCustom
                                            ? "bg-primary text-background border-primary shadow-sm"
                                            : "bg-surface-container-high/60 border-surface-container-high text-on-surface hover:border-primary/40"
                                    }`}
                                >
                                    {days} dni
                                </button>
                            ))}
                            <button
                                type="button"
                                onClick={() => setShowCustom(true)}
                                className={`min-h-11 px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                    showCustom
                                        ? "bg-primary text-background border-primary shadow-sm"
                                        : "bg-surface-container-high/60 border-surface-container-high text-on-surface hover:border-primary/40"
                                }`}
                            >
                                Własna liczba dni
                            </button>
                        </div>

                        {showCustom && (
                            <div className="max-w-xs">
                                <Input
                                    id="horizonDays"
                                    type="number"
                                    min={1}
                                    max={365}
                                    value={data.bookingHorizonDays}
                                    onChange={(e) =>
                                        onChange("bookingHorizonDays", Math.max(1, parseInt(e.target.value) || 1))
                                    }
                                />
                            </div>
                        )}
                        <span className="text-xs text-on-surface-variant mt-1 block">
                            Domyślnie: 30 dni. Klienci nie będą widzieć slotów poza tym zakresem.
                        </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-surface-container-high/40">
                        <div>
                            <FieldLabel
                                label="Najpóźniejsza rezerwacja przed wizytą (godziny)"
                                htmlFor="minBookingHoursAhead"
                                required
                            />
                            <Input
                                id="minBookingHoursAhead"
                                type="number"
                                min={0}
                                max={72}
                                value={data.minBookingHoursAhead}
                                onChange={(e) =>
                                    onChange("minBookingHoursAhead", Math.max(0, parseInt(e.target.value) || 0))
                                }
                            />
                            <span className="text-xs text-on-surface-variant mt-1 block">
                                np. 1 h blokuje zapis na wizytę za 15 minut
                            </span>
                        </div>

                        <div>
                            <FieldLabel
                                label="Czas na opłacenie online (minuty)"
                                htmlFor="pendingPaymentTimeoutMin"
                                required
                            />
                            <Input
                                id="pendingPaymentTimeoutMin"
                                type="number"
                                min={5}
                                max={120}
                                value={data.pendingPaymentTimeoutMin}
                                onChange={(e) =>
                                    onChange("pendingPaymentTimeoutMin", Math.max(5, parseInt(e.target.value) || 15))
                                }
                            />
                            <span className="text-xs text-on-surface-variant mt-1 block">
                                Domyślnie: 15 min na dokonanie płatności
                            </span>
                        </div>

                        <div>
                            <FieldLabel
                                label="Bezpłatne odwołanie do … h przed wizytą"
                                htmlFor="minCancelHours"
                                required
                            />
                            <Input
                                id="minCancelHours"
                                type="number"
                                min={0}
                                max={72}
                                value={data.minCancelHours}
                                onChange={(e) =>
                                    onChange("minCancelHours", Math.max(0, parseInt(e.target.value) || 0))
                                }
                            />
                            <span className="text-xs text-on-surface-variant mt-1 block">
                                Później: pierwsze odwołanie bez konsekwencji, każde kolejne dolicza ostrzeżenie. Płatność online zawsze wraca w całości.
                            </span>
                        </div>
                    </div>
                </div>
            </Card>

            <OpeningHoursEditor value={data.openingHours} onChange={onOpeningHoursChange} />

            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <Clock className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Domyślna przerwa zespołu
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Proponowana przy tworzeniu grafiku nowego barbera
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <FieldLabel htmlFor="defaultBreakStart" label="Domyślny Początek Przerwy" />
                        <Input
                            id="defaultBreakStart"
                            type="time"
                            value={data.defaultBreakStart}
                            onChange={(e) => onChange("defaultBreakStart", e.target.value)}
                        />
                    </div>

                    <div>
                        <FieldLabel htmlFor="defaultBreakEnd" label="Domyślny Koniec Przerwy" />
                        <Input
                            id="defaultBreakEnd"
                            type="time"
                            value={data.defaultBreakEnd}
                            onChange={(e) => onChange("defaultBreakEnd", e.target.value)}
                        />
                    </div>
                </div>
            </Card>
        </div>
    );
}
