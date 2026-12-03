import { Spinner } from "@/lib/ui/Spinner";

/**
 * Stan ładowania (Skeleton) dla siatki kalendarza wizyt (/admin/calendar).
 */
export default function CalendarLoading() {
    return (
        <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Ładowanie kalendarza...">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-surface-container border border-surface-container-high shadow-xl">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-surface-container-highest" />
                    <div className="w-44 h-7 bg-surface-container-highest rounded-lg" />
                    <div className="w-10 h-10 rounded-xl bg-surface-container-highest" />
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-24 h-9 bg-surface-container-highest rounded-xl" />
                    <div className="w-24 h-9 bg-surface-container-highest rounded-xl" />
                    <div className="w-36 h-9 bg-primary/20 rounded-xl" />
                </div>
            </div>

            <div className="bg-surface-container border border-surface-container-high rounded-2xl shadow-xl overflow-hidden p-4">
                <div className="grid grid-cols-4 gap-4 pb-4 border-b border-surface-container-high">
                    {[...Array(4)].map((_, i) => (
                        <div key={i} className="flex items-center gap-2.5 p-2 rounded-xl bg-surface-container-high/60">
                            <div className="w-8 h-8 rounded-full bg-surface-container-highest shrink-0" />
                            <div className="space-y-1 flex-1">
                                <div className="w-20 h-3 bg-surface-container-highest rounded" />
                                <div className="w-12 h-2 bg-surface-container-highest/60 rounded" />
                            </div>
                        </div>
                    ))}
                </div>

                <div className="h-96 flex flex-col items-center justify-center gap-3">
                    <Spinner size="lg" variant="primary" />
                    <span className="text-xs text-on-surface-variant font-medium">Ładowanie grafiku i rezerwacji...</span>
                </div>
            </div>
        </div>
    );
}
