import "server-only";
import { prisma } from "@/lib/prisma";
import { getPublicOpeningHours } from "./opening-hours";
import type { OpeningHour } from "./opening-hours-shared";

export interface PublicSalonProfile {
    name: string;
    addressStreet: string;
    addressPostalCode: string;
    addressCity: string;
    phone: string;
    email: string;
    mapUrl: string | null;
    openingHours: OpeningHour[];
}

/**
 * Dane kontaktowe dla stron publicznych (kontakt, stopka, e-maile).
 * Zwykła funkcja serwerowa — NIE Server Action, więc nie jest wywoływalna z przeglądarki.
 * Tylko odczyt: brak rekordu → `null` (bez tworzenia wiersza domyślnego przy anonimowym żądaniu).
 */
export async function getPublicSalonProfile(): Promise<PublicSalonProfile | null> {
    const row = await prisma.salonSettings.findUnique({
        where: { id: "default" },
        select: {
            companyName: true,
            addressStreet: true,
            addressPostalCode: true,
            addressCity: true,
            phoneContact: true,
            emailContact: true,
            mapUrl: true,
        },
    });
    if (!row) return null;
    return {
        name: row.companyName,
        addressStreet: row.addressStreet,
        addressPostalCode: row.addressPostalCode,
        addressCity: row.addressCity,
        phone: row.phoneContact,
        email: row.emailContact,
        mapUrl: row.mapUrl,
        openingHours: await getPublicOpeningHours(),
    };
}
