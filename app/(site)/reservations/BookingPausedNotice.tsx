import Link from "next/link";
import { CalendarOff, Phone } from "lucide-react";
import { btnPrimary } from "@/lib/ui/buttons";

/** Komunikat strony rezerwacji, gdy rezerwacje online są wyłączone w ustawieniach (tryb awaryjny). */
export function BookingPausedNotice({ phone }: { phone: string | null }) {
    return (
        <div className="min-h-[60vh] w-full flex items-center justify-center px-4 py-16">
            <div className="w-full max-w-lg rounded-2xl border border-surface-container-high bg-surface-container-low p-6 sm:p-8 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                    <CalendarOff className="w-6 h-6" aria-hidden="true" />
                </div>
                <h1 className="text-2xl font-headline font-bold text-on-surface">Rezerwacje online są chwilowo wstrzymane</h1>
                <p className="text-sm text-on-surface-variant">
                    Umówione wizyty odbywają się normalnie. Nowy termin ustalisz telefonicznie.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                    {phone && (
                        <a href={`tel:${phone.replace(/\s+/g, "")}`} className={btnPrimary("md")}>
                            <Phone className="w-4 h-4" aria-hidden="true" />
                            {phone}
                        </a>
                    )}
                    <Link
                        href="/contact"
                        className="inline-flex items-center justify-center min-h-11 px-4 rounded-xl border border-surface-container-high text-sm font-semibold text-on-surface hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        Kontakt
                    </Link>
                </div>
            </div>
        </div>
    );
}
