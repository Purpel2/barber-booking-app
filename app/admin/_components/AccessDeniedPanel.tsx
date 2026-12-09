import Link from "next/link";
import { ShieldAlert, Armchair, CalendarDays } from "lucide-react";

/** Panel „Brak uprawnień”, wspólny dla /admin/brak-dostepu i obsługi błędów panelu. */
export function AccessDeniedPanel() {
    return (
        <div className="min-h-[60vh] flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-8 shadow-2xl text-center space-y-5">
                <div className="w-16 h-16 rounded-2xl bg-warning-bg border border-warning-border flex items-center justify-center text-warning-fg mx-auto shadow-inner">
                    <ShieldAlert className="w-8 h-8" />
                </div>

                <div className="space-y-2">
                    <span className="text-xs font-bold uppercase tracking-label text-warning-fg">
                        Brak uprawnień dostępu
                    </span>
                    <h1 className="font-headline font-bold text-2xl text-on-surface">
                        Strefa ograniczona
                    </h1>
                    <p className="text-xs text-on-surface-variant max-w-sm mx-auto leading-relaxed">
                        Twoje konto pracownicze nie posiada wymaganych uprawnień do przeglądania tego modułu. Jeśli potrzebujesz dostępu do finansów, ustawień lub raportów, skontaktuj się z właścicielem salonu Fresh Cut.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-3">
                    <Link
                        href="/staff/my-chair"
                        className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-md min-h-11"
                    >
                        <Armchair className="w-4 h-4" />
                        <span>Mój Fotel (Widok Sali)</span>
                    </Link>

                    <Link
                        href="/admin/calendar"
                        className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-xs flex items-center justify-center gap-2 transition-colors border border-surface-container-highest"
                    >
                        <CalendarDays className="w-4 h-4" />
                        <span>Kalendarz wizyt</span>
                    </Link>
                </div>
            </div>
        </div>
    );
}
