import Link from "next/link";
import { CalendarPlus, Compass, Home } from "lucide-react";
import { BrandMark } from "@/lib/ui/BrandMark";
import { BackIfInternal } from "@/app/components/BackIfInternal";

export const metadata = {
    title: "Nie znaleziono strony",
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const BTN = `min-h-11 w-full sm:w-auto px-5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${FOCUS}`;

/**
 * Strona 404 witryny: strona główna (główna akcja), rezerwacja, „Wróć” tylko po przejściu z naszej strony.
 * Panel admina ma własną (app/admin/not-found.tsx).
 */
export default function NotFound() {
    return (
        <main className="min-h-dvh bg-background text-on-surface flex flex-col items-center justify-center px-4 py-12">
            <Link href="/" aria-label="Fresh Cut — strona główna" className={`mb-10 rounded-xl ${FOCUS}`}>
                <BrandMark />
            </Link>
            <div className="w-full max-w-md bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-8 text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/30 flex items-center justify-center text-primary mx-auto">
                    <Compass className="w-7 h-7" aria-hidden />
                </div>
                <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Błąd 404</p>
                    <h1 className="font-headline font-bold text-2xl">Tej strony nie ma</h1>
                    <p className="text-sm text-on-surface-variant">Link mógł się zmienić albo strona została usunięta. Wizytę zarezerwujesz w kilka kliknięć.</p>
                </div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-3 pt-1">
                    <Link href="/" className={`${BTN} bg-primary text-on-primary hover:bg-primary-hover`}>
                        <Home className="w-4 h-4" aria-hidden /> Strona główna
                    </Link>
                    <Link href="/reservations" className={`${BTN} border border-primary/40 text-primary hover:bg-primary/10`}>
                        <CalendarPlus className="w-4 h-4" aria-hidden /> Zarezerwuj wizytę
                    </Link>
                    <BackIfInternal className={`${BTN} text-on-surface-variant hover:text-on-surface`} />
                </div>
            </div>
        </main>
    );
}
