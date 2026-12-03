import {
    type FilterFieldSchema,
    type FilterGroup,
    translateFilterGroupToPrisma,
    CommonRelationalTranslators,
} from "./filter-translator";

/**
 * Zwraca schemat pól filtrujących dla segmentacji bazy klientów w module komunikacji.
 */
export function getAudienceFilterFields(
    barbers: Array<{ id: string; name: string }> = []
): FilterFieldSchema[] {
    return [
        {
            id: "fullName",
            label: "Imię i nazwisko",
            type: "string",
            operators: ["contains", "equals"],
            placeholder: "Wpisz fragment nazwiska klienta...",
        },
        {
            id: "email",
            label: "Adres e-mail",
            type: "string",
            operators: ["contains", "equals"],
            placeholder: "np. @gmail.com",
        },
        {
            id: "isVip",
            label: "Klub VIP (Aktywny)",
            type: "boolean",
            operators: ["equals", "not_equals"],
            customTranslator: CommonRelationalTranslators.isVipActive,
        },
        {
            id: "inactiveDays",
            label: "Dni od ostatniej wizyty",
            type: "number",
            operators: ["gt", "gte", "lt", "lte"],
            placeholder: "np. 30 (ponad miesiąc)",
            customTranslator: CommonRelationalTranslators.daysSinceLastVisit,
        },
        {
            id: "noShowStrikes",
            label: "Ostrzeżenia No-Show",
            type: "number",
            operators: ["gte", "gt", "equals"],
            placeholder: "np. 1",
            customTranslator: CommonRelationalTranslators.noShowCountFilter,
        },
        {
            id: "favoriteBarberId",
            label: "Ulubiony fryzjer",
            type: "enum",
            operators: ["equals", "not_equals"],
            options: barbers.map((b) => ({ label: b.name, value: b.id })),
        },
        {
            id: "isBlocked",
            label: "Konto zablokowane",
            type: "boolean",
            operators: ["equals"],
        },
        {
            id: "isGuest",
            label: "Konto gościa (bez hasła)",
            type: "boolean",
            operators: ["equals"],
        },
    ];
}

/**
 * Tłumaczy FilterGroup segmentu na bezpieczną klauzulę Prisma WHERE dla modelu User.
 * Automatycznie wymusza pominięcie użytkowników zarchiwizowanych/usuniętych.
 */
export function translateAudienceFilterToPrisma(
    filterGroup: FilterGroup | null | undefined,
    barbers: Array<{ id: string; name: string }> = []
): Record<string, unknown> {
    const fields = getAudienceFilterFields(barbers);
    const translated = translateFilterGroupToPrisma(filterGroup, fields);

    const baseWhere = { isArchived: false, deletedAt: null };

    if (!translated || Object.keys(translated).length === 0) {
        return baseWhere;
    }

    return {
        AND: [baseWhere, translated],
    };
}
