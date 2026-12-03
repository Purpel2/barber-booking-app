import type { Permission } from "@prisma/client";

export interface PermissionMeta {
    key: Permission;
    label: string;
    description: string;
}

export const PERMISSION_GROUPS: { title: string; permissions: PermissionMeta[] }[] = [
    {
        title: "Kalendarz i grafiki",
        permissions: [
            { key: "VIEW_SALON_CALENDAR", label: "Podgląd kalendarza", description: "Wspólny kalendarz salonu i rozkład dnia." },
            { key: "MANAGE_APPOINTMENTS", label: "Wizyty i kasa", description: "Tworzenie, zmiana i rozliczanie wizyt, walk-in, zamknięcie kasetki." },
            { key: "MANAGE_SCHEDULES", label: "Grafiki i wyjątki", description: "Grafik stały, nieobecności, inne godziny, przerwy." },
        ],
    },
    {
        title: "Klienci",
        permissions: [
            { key: "VIEW_CUSTOMERS", label: "Baza klientów", description: "Profile klientów, historia wizyt, kontakty." },
            { key: "MANAGE_NO_SHOW", label: "Ostrzeżenia no-show", description: "Nakładanie i zdejmowanie ostrzeżeń i blokad." },
            { key: "MANAGE_COMMUNICATIONS", label: "Komunikacja", description: "Wiadomości z formularza, kampanie, opinie i FAQ." },
        ],
    },
    {
        title: "Oferta i zespół",
        permissions: [
            { key: "MANAGE_SERVICES", label: "Usługi, cennik, promocje", description: "Katalog usług, stawki barberów, promocje." },
            { key: "MANAGE_STAFF", label: "Zespół i role", description: "Pracownicy, zaproszenia, role i uprawnienia." },
        ],
    },
    {
        title: "Finanse i system",
        permissions: [
            { key: "VIEW_FINANCES", label: "Finanse i raporty", description: "Obroty, transakcje, prowizje, kwoty w kasetce." },
            { key: "ISSUE_REFUNDS", label: "Zwroty płatności", description: "Korekty i zwroty (gotówka, karta, Stripe)." },
            { key: "EXPORT_DATA", label: "Eksport danych", description: "Pobieranie CSV z list klientów, transakcji i raportów." },
            { key: "MANAGE_SETTINGS", label: "Ustawienia salonu", description: "Reguły rezerwacji, płatności, moduły, dziennik audytu." },
        ],
    },
];

export const PERMISSION_META: PermissionMeta[] = PERMISSION_GROUPS.flatMap((g) => g.permissions);

export const PERMISSION_LABEL: Record<Permission, string> = Object.fromEntries(
    PERMISSION_META.map((p) => [p.key, p.label])
) as Record<Permission, string>;

export interface RoleTemplate {
    id: string;
    name: string;
    description: string;
    isProvider: boolean;
    color: string;
    permissions: Permission[];
}

const RECEPTION: Permission[] = [
    "VIEW_SALON_CALENDAR",
    "MANAGE_APPOINTMENTS",
    "VIEW_CUSTOMERS",
    "MANAGE_NO_SHOW",
    "MANAGE_COMMUNICATIONS",
];
const BARBER: Permission[] = ["VIEW_SALON_CALENDAR", "MANAGE_APPOINTMENTS", "VIEW_CUSTOMERS"];

export const ROLE_TEMPLATES: RoleTemplate[] = [
    {
        id: "owner",
        name: "Właściciel",
        description: "Pełny dostęp: finanse, zespół, ustawienia.",
        isProvider: false,
        color: "#d97706",
        permissions: PERMISSION_META.map((p) => p.key),
    },
    {
        id: "reception",
        name: "Recepcja",
        description: "Kalendarz, wizyty i kasa, klienci, komunikacja.",
        isProvider: false,
        color: "#3b82f6",
        permissions: RECEPTION,
    },
    {
        id: "barber",
        name: "Barber",
        description: "Przyjmuje klientów: swój fotel, kalendarz, rozliczenie wizyty.",
        isProvider: true,
        color: "#10b981",
        permissions: BARBER,
    },
    {
        id: "barber-reception",
        name: "Barber + Recepcja",
        description: "Przyjmuje klientów i obsługuje recepcję.",
        isProvider: true,
        color: "#8b5cf6",
        permissions: Array.from(new Set([...BARBER, ...RECEPTION])),
    },
];
