import BookingClient from "./BookingClient";
import { getBarbers } from "./actions";

/**
 * Strona rezerwacji: aktywni barberzy pobierani na serwerze, żeby wybór barbera był gotowy od pierwszego renderu.
 * @returns Kreator rezerwacji.
 */
export default async function ReservationsPage() {
    const barbers = await getBarbers();
    return <BookingClient initialBarbers={barbers.data} />;
}
