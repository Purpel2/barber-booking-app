"use client";

import { Card, FieldLabel, Input } from "@/app/admin/_kit/ui";
import { Building2, MapPin } from "lucide-react";

interface CompanySectionProps {
    data: {
        companyName: string;
        nip: string;
        regon: string;
        addressStreet: string;
        addressCity: string;
        addressPostalCode: string;
        phoneContact: string;
        emailContact: string;
        logoUrl: string;
        mapUrl: string;
    };
    onChange: (field: string, value: string) => void;
}

/** Sekcja ustawień „Dane firmy”: nazwa, NIP, REGON, adres i dane kontaktowe. */
export function CompanySection({ data, onChange }: CompanySectionProps) {
    return (
        <div className="space-y-6">
            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <Building2 className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Dane Rejestrowe i Identyfikacja Salonu
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Informacje wykorzystywane na fakturach, potwierdzeniach rezerwacji i w stopce strony
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                        <FieldLabel htmlFor="companyName" label="Nazwa Firmy / Salonu" required />
                        <Input
                            id="companyName"
                            value={data.companyName}
                            onChange={(e) => onChange("companyName", e.target.value)}
                            placeholder="np. Fresh Cut Barbershop Sp. z o.o."
                        />
                        <span className="text-xs text-on-surface-variant mt-1 block">
                            Domyślnie: Fresh Cut Barbershop
                        </span>
                    </div>

                    <div>
                        <FieldLabel htmlFor="nip" label="Numer NIP" />
                        <Input
                            id="nip"
                            value={data.nip}
                            onChange={(e) => onChange("nip", e.target.value)}
                            placeholder="np. 5252819283"
                        />
                    </div>

                    <div>
                        <FieldLabel htmlFor="regon" label="Numer REGON" />
                        <Input
                            id="regon"
                            value={data.regon}
                            onChange={(e) => onChange("regon", e.target.value)}
                            placeholder="np. 389271829"
                        />
                    </div>
                </div>
            </Card>

            <Card variant="default" padding="lg">
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-6">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <MapPin className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">
                            Lokalizacja i Kontakt do Salonu
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Adres stacjonarny prezentowany klientom w aplikacji i nawigacji
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-2">
                        <FieldLabel htmlFor="addressStreet" label="Ulica i numer lokalu" required />
                        <Input
                            id="addressStreet"
                            value={data.addressStreet}
                            onChange={(e) => onChange("addressStreet", e.target.value)}
                            placeholder="np. ul. Marszałkowska 10/2"
                        />
                    </div>

                    <div>
                        <FieldLabel htmlFor="addressPostalCode" label="Kod pocztowy" required />
                        <Input
                            id="addressPostalCode"
                            value={data.addressPostalCode}
                            onChange={(e) => onChange("addressPostalCode", e.target.value)}
                            placeholder="00-001"
                        />
                    </div>

                    <div>
                        <FieldLabel htmlFor="addressCity" label="Miejscowość" required />
                        <Input
                            id="addressCity"
                            value={data.addressCity}
                            onChange={(e) => onChange("addressCity", e.target.value)}
                            placeholder="Warszawa"
                        />
                    </div>

                    <div>
                        <FieldLabel htmlFor="phoneContact" label="Telefon kontaktowy" required />
                        <Input
                            id="phoneContact"
                            value={data.phoneContact}
                            onChange={(e) => onChange("phoneContact", e.target.value)}
                            placeholder="+48 22 123 45 67"
                        />
                    </div>

                    <div>
                        <FieldLabel htmlFor="emailContact" label="Adres e-mail" required />
                        <Input
                            id="emailContact"
                            type="email"
                            value={data.emailContact}
                            onChange={(e) => onChange("emailContact", e.target.value)}
                            placeholder="kontakt@freshcut.pl"
                        />
                    </div>

                    <div className="md:col-span-3">
                        <FieldLabel htmlFor="mapUrl" label="Link do Mapy Google (Nawigacja)" />
                        <Input
                            id="mapUrl"
                            value={data.mapUrl}
                            onChange={(e) => onChange("mapUrl", e.target.value)}
                            placeholder="https://maps.google.com/..."
                        />
                    </div>
                </div>
            </Card>
        </div>
    );
}
