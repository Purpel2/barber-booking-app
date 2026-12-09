import Link from "next/link";
import { Compass, Home, Search } from "lucide-react";

/**
 * Ekran 404 (Nie znaleziono) dla nieistniejących tras wewnątrz panelu administratora.
 */
export default function AdminNotFound() {
    return (
        <div className="min-h-[60vh] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-8 shadow-2xl text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary mx-auto shadow-inner">
                    <Compass className="w-7 h-7" />
                </div>

                <div className="space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-label text-primary">
                        Błąd 404
                    </span>
                    <h2 className="font-headline font-bold text-xl text-on-surface">
                        Nie znaleziono podstrony
                    </h2>
                    <p className="text-xs text-on-surface-variant max-w-xs mx-auto">
                        Szukany moduł, kartoteka lub zasób nie istnieje w panelu administratora Fresh Cut.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <Link
                        href="/admin"
                        className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-md min-h-11"
                    >
                        <Home className="w-4 h-4" />
                        <span>Przejdź do pulpitu</span>
                    </Link>

                    <Link
                        href="/admin/calendar"
                        className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-xs flex items-center justify-center gap-2 transition-colors border border-surface-container-highest"
                    >
                        <Search className="w-4 h-4" />
                        <span>Kalendarz wizyt</span>
                    </Link>
                </div>
            </div>
        </div>
    );
}
