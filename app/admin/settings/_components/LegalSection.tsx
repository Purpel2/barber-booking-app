"use client";

import { Card, FieldLabel, Textarea } from "@/app/admin/_kit/ui";
import { FileText, ShieldCheck } from "lucide-react";

interface LegalSectionProps {
    data: {
        termsOfService: string;
        privacyPolicy: string;
        cancellationPolicy: string;
    };
    onChange: (field: string, value: string) => void;
}

/** Sekcja ustawień „Dokumenty prawne”: regulamin i polityka prywatności. */
export function LegalSection({ data, onChange }: LegalSectionProps) {
    return (
        <div className="space-y-6">
            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <FileText className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Regulamin Świadczenia Usług Barberskich
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Treść akceptowana przez klientów podczas składania rezerwacji
                        </span>
                    </div>
                </div>

                <div>
                    <FieldLabel htmlFor="terms" label="Treść Regulaminu" />
                    <Textarea
                        id="terms"
                        rows={6}
                        value={data.termsOfService}
                        onChange={(e) => onChange("termsOfService", e.target.value)}
                        placeholder="Wpisz pełną treść regulaminu..."
                    />
                </div>
            </Card>

            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <ShieldCheck className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Polityka Prywatności i Informacja RODO
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Zasady przetwarzania danych osobowych klientów salonu
                        </span>
                    </div>
                </div>

                <div>
                    <FieldLabel htmlFor="privacy" label="Treść Polityki Prywatności" />
                    <Textarea
                        id="privacy"
                        rows={6}
                        value={data.privacyPolicy}
                        onChange={(e) => onChange("privacyPolicy", e.target.value)}
                        placeholder="Wpisz treść klauzuli informacyjnej RODO..."
                    />
                </div>
            </Card>

            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <FileText className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Zasady i Warunki Odwoływania Wizyt
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Informacja widoczna dla klienta w e-mailu z potwierdzeniem rezerwacji
                        </span>
                    </div>
                </div>

                <div>
                    <FieldLabel htmlFor="cancelPolicy" label="Warunki Odwołania Wizyty" />
                    <Textarea
                        id="cancelPolicy"
                        rows={4}
                        value={data.cancellationPolicy}
                        onChange={(e) => onChange("cancellationPolicy", e.target.value)}
                        placeholder="np. Bezpłatne odwołanie wizyty przysługuje do 2 godzin przed terminem..."
                        aria-describedby="cancelPolicy-refund"
                    />
                    <p id="cancelPolicy-refund" className="mt-2 text-xs text-on-surface-variant">
                        Zasady działające automatycznie (D-05, D-18): odwołanie wizyty opłaconej online zawsze zwraca pełną kwotę przez Stripe (także przez salon).
                        Odwołanie później niż limit z sekcji „Rezerwacje”: pierwsze bez konsekwencji, każde kolejne dolicza ostrzeżenie No-Show. Opisz to w treści polityki.
                    </p>
                </div>
            </Card>
        </div>
    );
}
