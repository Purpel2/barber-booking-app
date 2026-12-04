import "server-only";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { normalizeSpecialties, type BarberPageTexts } from "./page-text-rules";

export { validateBarberPageTexts } from "./page-text-rules";

/** Zapisuje cytat, pełną biografię i specjalizacje barbera (BarberProfile); puste pola zapisuje jako null, a pominięcie wszystkich niczego nie zmienia. */
export async function saveBarberPageTexts(barberId: string, texts: BarberPageTexts): Promise<void> {
    if (texts.quote === undefined && texts.fullBio === undefined && texts.specialties === undefined) return;
    const data = {
        ...(texts.quote !== undefined ? { quote: texts.quote.trim() || null } : {}),
        ...(texts.fullBio !== undefined ? { fullBio: texts.fullBio.trim() || null } : {}),
        ...(texts.specialties !== undefined ? { specialties: normalizeSpecialties(texts.specialties) } : {}),
    };
    await prisma.barberProfile.upsert({ where: { barberId }, create: { barberId, ...data }, update: data });
}

/** Odświeża widoki, które pokazują barberów: panel, rezerwację, stronę główną, stronę Barberzy i portfolio. */
export function revalidateBarberPages(): void {
    for (const path of ["/admin/staff", "/admin/calendar", "/reservations", "/", "/barbers", "/portfolio"]) revalidatePath(path);
}
