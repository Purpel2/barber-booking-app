import BookingClient from "./BookingClient";
import { getBarbers } from "./actions";
import { BookingPausedNotice } from "./BookingPausedNotice";
import { isFeatureEnabled } from "@/lib/settings/features";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";

/**
 * Strona rezerwacji: aktywni barberzy pobierani na serwerze, żeby wybór barbera był gotowy od pierwszego renderu.
 * Przy wyłączonych rezerwacjach online (Ustawienia → Moduły) pokazuje komunikat z telefonem salonu.
 * @returns Kreator rezerwacji albo komunikat o wstrzymaniu.
 */
export default async function ReservationsPage() {
    if (!(await isFeatureEnabled("onlineBooking"))) {
        const profile = await getPublicSalonProfile().catch(() => null);
        const phone = profile?.phone?.trim() || process.env.NEXT_PUBLIC_SALON_PHONE?.trim() || null;
        return <BookingPausedNotice phone={phone} />;
    }
    const barbers = await getBarbers();
    return <BookingClient initialBarbers={barbers.data} />;
}
