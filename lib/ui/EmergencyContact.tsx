import { Phone } from "lucide-react";

const PHONE = process.env.NEXT_PUBLIC_SALON_PHONE?.trim() || null;

/**
 * Telefon salonu na wypadek awarii (z NEXT_PUBLIC_SALON_PHONE, bez zapytań do bazy, więc działa także przy jej awarii).
 * Bez ustawionej zmiennej nic nie renderuje.
 */
export function EmergencyContact() {
    if (!PHONE) return null;
    return (
        <p className="text-sm text-on-surface">
            Rezerwacja online chwilowo niedostępna? Zadzwoń:{" "}
            <a
                href={`tel:${PHONE.replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
            >
                <Phone className="w-4 h-4" aria-hidden /> {PHONE}
            </a>
        </p>
    );
}
