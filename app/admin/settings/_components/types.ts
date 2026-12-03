import type { LucideIcon } from "lucide-react";
import { Building2, Calendar, CreditCard, Ban, FileText, Sliders } from "lucide-react";

export type SettingsSectionKey = "company" | "bookings" | "payments" | "blocks" | "legal" | "modules";

export interface SettingsTabItem {
    key: SettingsSectionKey;
    label: string;
    description: string;
    icon: LucideIcon;
}

export const SETTINGS_TABS: SettingsTabItem[] = [
    {
        key: "company",
        label: "Dane Salonu & Kontakt",
        description: "Adres, NIP, dane rejestrowe i kontakt",
        icon: Building2,
    },
    {
        key: "bookings",
        label: "Horyzont & Godziny",
        description: "Terminarz, okno wyprzedzenia i godziny otwarcia",
        icon: Calendar,
    },
    {
        key: "payments",
        label: "Płatności & No-Show",
        description: "Metody płatności, polityka niestawiennictwa i kaucje",
        icon: CreditCard,
    },
    {
        key: "blocks",
        label: "Blokady & Święta",
        description: "Dni wolne od pracy, przerwy serwisowe i wyłączenia",
        icon: Ban,
    },
    {
        key: "legal",
        label: "Treści Prawne",
        description: "Regulamin świadczenia usług, RODO i polityka odwołań",
        icon: FileText,
    },
    {
        key: "modules",
        label: "Moduły & Funkcje",
        description: "Włączanie lub wyłączanie modułów salonu",
        icon: Sliders,
    },
];
