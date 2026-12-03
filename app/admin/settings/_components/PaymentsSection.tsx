"use client";

import { Card, FieldLabel, Input } from "@/app/admin/_kit/ui";
import { CreditCard, ShieldAlert, Sparkles, AlertTriangle } from "lucide-react";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";

interface PaymentsSectionProps {
    data: {
        allowOnSitePayment: boolean;
        allowOnlinePayment: boolean;
        enforceOnlineOnStrikes: boolean;
        maxNoShowStrikes: number;
        noShowExpirationDays: number;
        autoUnblockOnClear: boolean;
        vipDiscountEnabled: boolean;
        noShowFeeAmount: number;
        lateCancelFeeAmount: number;
    };
    onChange: (field: string, value: boolean | number) => void;
}

/** Sekcja ustawień „Płatności”: metody płatności, przedpłaty i opłaty za nieobecność. */
export function PaymentsSection({ data, onChange }: PaymentsSectionProps) {
    return (
        <div className="space-y-6">
            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <CreditCard className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Aktywne Metody Płatności
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Wybierz kanały płatności udostępniane klientom podczas rezerwacji
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <label className={`p-4 rounded-2xl border transition-colors cursor-pointer flex items-start gap-3.5 min-h-11 ${
                            data.allowOnlinePayment
                                ? "bg-primary/10 border-primary/40 shadow-sm"
                                : "bg-surface-container-high/40 border-surface-container-high opacity-70"
                        }`}>
                        <Checkbox bare checked={data.allowOnlinePayment} onChange={() => onChange("allowOnlinePayment", !data.allowOnlinePayment)} className="mt-0.5" />
                        <div>
                            <div className="text-xs font-bold text-on-surface">
                                Płatność online (karta, BLIK)
                            </div>
                            <div className="text-xs text-on-surface-variant mt-1">
                                Wymaga uiszczenia opłaty lub kaucji przed potwierdzeniem terminu.
                            </div>
                        </div>
                    </label>

                    <label className={`p-4 rounded-2xl border transition-colors cursor-pointer flex items-start gap-3.5 min-h-11 ${
                            data.allowOnSitePayment
                                ? "bg-primary/10 border-primary/40 shadow-sm"
                                : "bg-surface-container-high/40 border-surface-container-high opacity-70"
                        }`}>
                        <Checkbox bare checked={data.allowOnSitePayment} onChange={() => onChange("allowOnSitePayment", !data.allowOnSitePayment)} className="mt-0.5" />
                        <div>
                            <div className="text-xs font-bold text-on-surface">
                                Płatność w salonie (gotówka, karta)
                            </div>
                            <div className="text-xs text-on-surface-variant mt-1">
                                Klient rozlicza się bezpośrednio po wykonaniu usługi u barbera.
                            </div>
                        </div>
                    </label>
                </div>

                {!data.allowOnlinePayment && !data.allowOnSitePayment && (
                    <div className="mt-4 p-3 rounded-xl bg-danger-bg border border-danger-border text-xs text-danger-fg flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Przynajmniej jedna metoda płatności musi pozostać włączona!</span>
                    </div>
                )}
            </Card>

            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <ShieldAlert className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Ochrona przed nieobecnościami
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Przedpłata dla klientów, którzy nie przychodzą na wizyty
                        </span>
                    </div>
                </div>

                <div className="space-y-4">
                    <label className={`p-4 rounded-2xl border transition-colors cursor-pointer flex items-start gap-3.5 min-h-11 ${
                            data.enforceOnlineOnStrikes
                                ? "bg-primary/10 border-primary/40 shadow-sm"
                                : "bg-surface-container-high/40 border-surface-container-high"
                        }`}>
                        <Checkbox bare checked={data.enforceOnlineOnStrikes} onChange={() => onChange("enforceOnlineOnStrikes", !data.enforceOnlineOnStrikes)} className="mt-0.5" />
                        <div>
                            <div className="text-xs font-bold text-on-surface">
                                Wymagaj pełnej przedpłaty po przekroczeniu limitu nieobecności
                            </div>
                            <div className="text-xs text-on-surface-variant mt-1">
                                Klienci z przekroczonym limitem niestawień nie będą mogli wybrać opcji „Płatność na miejscu”.
                            </div>
                        </div>
                    </label>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                        <div>
                            <FieldLabel
                                label="Maksymalna liczba incydentów No-Show (Strikes)"
                                htmlFor="maxNoShowStrikes"
                                required
                            />
                            <Input
                                id="maxNoShowStrikes"
                                type="number"
                                min={1}
                                max={10}
                                value={data.maxNoShowStrikes}
                                onChange={(e) =>
                                    onChange("maxNoShowStrikes", Math.max(1, parseInt(e.target.value) || 1))
                                }
                            />
                            <span className="text-xs text-on-surface-variant mt-1 block">
                                Domyślnie: 3 incydenty
                            </span>
                        </div>

                        <div>
                            <FieldLabel
                                label="Wygasanie incydentów No-Show (dni)"
                                htmlFor="noShowExpirationDays"
                                required
                            />
                            <Input
                                id="noShowExpirationDays"
                                type="number"
                                min={1}
                                max={365}
                                value={data.noShowExpirationDays}
                                onChange={(e) =>
                                    onChange("noShowExpirationDays", Math.max(1, parseInt(e.target.value) || 60))
                                }
                            />
                            <span className="text-xs text-on-surface-variant mt-1 block">
                                Po ilu dniach punkty karne ulegają przedawnieniu
                            </span>
                        </div>
                    </div>
                </div>
            </Card>

            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <AlertTriangle className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">Opłaty za nieobecność</h2>
                        <span className="text-xs text-on-surface-variant">0 zł = brak opłaty. Kwoty są pokazywane klientowi przy rezerwacji i w regulaminie odwołań.</span>
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {([
                        ["noShowFeeAmount", "Opłata za nieobecność (zł)", "Pokazywana przy rezerwacji i w powiadomieniu o nieobecności; pobierana przy kolejnej wizycie"],
                        ["lateCancelFeeAmount", "Opłata za późne odwołanie (zł)", "Gdy klient odwoła po upływie okna bezpłatnego odwołania"],
                    ] as const).map(([key, label, hint]) => (
                        <div key={key}>
                            <FieldLabel label={label} htmlFor={key} />
                            <Input
                                id={key}
                                type="number"
                                min={0}
                                max={1000}
                                step={5}
                                value={data[key]}
                                onChange={(e) => onChange(key, Math.max(0, Number(e.target.value) || 0))}
                            />
                            <span className="text-xs text-on-surface-variant mt-1 block">{hint}</span>
                        </div>
                    ))}
                </div>
            </Card>

            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <Sparkles className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Klub VIP i Rabaty Abonamentowe
                        </h2>
                    </div>
                </div>

                <label className={`p-4 rounded-2xl border transition-colors cursor-pointer flex items-start gap-3.5 min-h-11 ${
                        data.vipDiscountEnabled
                            ? "bg-primary/10 border-primary/40 shadow-sm"
                            : "bg-surface-container-high/40 border-surface-container-high"
                    }`}>
                    <Checkbox bare checked={data.vipDiscountEnabled} onChange={() => onChange("vipDiscountEnabled", !data.vipDiscountEnabled)} className="mt-0.5" />
                    <div>
                        <div className="text-xs font-bold text-on-surface">
                            Zniżka VIP na kosmetyki w salonie (% z pakietu)
                        </div>
                        <div className="text-xs text-on-surface-variant mt-1">
                            Informacja w opisie Klubu VIP: płatność i odbiór w salonie, poza systemem. Usługi VIP rozlicza pula darmowych wizyt.
                        </div>
                    </div>
                </label>
            </Card>
        </div>
    );
}
