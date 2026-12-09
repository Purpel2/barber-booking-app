"use client";

import { Card } from "@/app/admin/_kit/ui";
import { Sliders, Sparkles, Check, KeyRound, CalendarCheck } from "lucide-react";

interface ModulesSectionProps {
    data: {
        moduleVipClubEnabled: boolean;
        onlineBookingEnabled: boolean;
        demoLoginEnabled: boolean;
    };
    onChange: (field: string, value: boolean) => void;
}

/** Sekcja ustawień „Moduły”: włączanie i wyłączanie funkcji salonu. */
export function ModulesSection({ data, onChange }: ModulesSectionProps) {
    const modules = [
        {
            key: "onlineBookingEnabled",
            label: "Rezerwacje online",
            description: "Wyłączone: klienci nie zarezerwują wizyty na stronie i widzą telefon salonu. Wizyty dodane w panelu i już umówione działają bez zmian. Przydatne przy awarii płatności lub przerwie technicznej.",
            icon: CalendarCheck,
            enabled: data.onlineBookingEnabled,
        },
        {
            key: "moduleVipClubEnabled",
            label: "Klub VIP & Pakiety Członkowskie",
            description: "Subskrypcje VIP, darmowe strzyżenia w pakietach i dedykowane zniżki",
            icon: Sparkles,
            enabled: data.moduleVipClubEnabled,
        },
        {
            key: "demoLoginEnabled",
            label: "Konta testowe na stronie logowania",
            description: "Przyciski Admin, Barber i Klient wypełniające formularz logowania. Hasło kont ustawiasz w zmiennej DEMO_ACCOUNTS_PASSWORD. Przyciski widzi każdy na stronie logowania.",
            icon: KeyRound,
            enabled: data.demoLoginEnabled,
        },
    ];

    return (
        <Card variant="default" padding="lg">
            <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                    <Sliders className="w-5 h-5 text-primary" />
                </div>
                <div>
                    <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                        Flagi Modułów Biznesowych (Feature Flags)
                    </h2>
                    <span className="text-xs text-on-surface-variant">
                        Włączaj lub wyłączaj funkcjonalności widoczne w panelu i aplikacji klienta
                    </span>
                </div>
            </div>

            <div className="space-y-4">
                {modules.map((mod) => {
                    const Icon = mod.icon;

                    return (
                        <div
                            key={mod.key}
                            onClick={() => onChange(mod.key, !mod.enabled)}
                            className={`p-4 rounded-2xl border transition-colors cursor-pointer flex items-center justify-between gap-4 ${mod.enabled
                                    ? "bg-primary/5 border-primary/30"
                                    : "bg-surface-container-high/40 border-surface-container-high opacity-75"
                                }`}
                        >
                            <div className="flex items-center gap-3.5 min-w-0">
                                <div
                                    className={`p-2.5 rounded-xl shrink-0 ${mod.enabled
                                            ? "bg-primary text-on-primary"
                                            : "bg-surface-container-high text-on-surface-variant"
                                        }`}
                                >
                                    <Icon className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-xs font-bold text-on-surface truncate">
                                        {mod.label}
                                    </h3>
                                    <p className="text-xs text-on-surface-variant mt-0.5">
                                        {mod.description}
                                    </p>
                                </div>
                            </div>

                            <div
                                className={`w-12 h-6 rounded-full p-1 transition-colors shrink-0 flex items-center ${mod.enabled ? "bg-primary justify-end" : "bg-surface-container-high justify-start"
                                    }`}
                            >
                                <div className="w-4 h-4 rounded-full bg-background shadow-md flex items-center justify-center">
                                    {mod.enabled && <Check className="w-2.5 h-2.5 text-primary stroke-3" />}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </Card>
    );
}
