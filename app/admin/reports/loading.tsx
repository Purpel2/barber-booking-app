import { Spinner } from "@/lib/ui/Spinner";

/**
 * Stan ładowania (Skeleton) dla modułu raportów i finansów (/admin/reports).
 */
export default function ReportsLoading() {
    return (
        <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Ładowanie raportów...">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-surface-container border border-surface-container-high shadow-xl">
                <div className="w-48 h-8 bg-surface-container-highest rounded-xl" />
                <div className="flex items-center gap-3">
                    <div className="w-36 h-9 bg-surface-container-highest rounded-xl" />
                    <div className="w-28 h-9 bg-primary/20 rounded-xl" />
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[...Array(3)].map((_, i) => (
                    <div key={i} className="bg-surface-container border border-surface-container-high rounded-2xl p-5 shadow-xl space-y-3">
                        <div className="w-24 h-3 bg-surface-container-highest rounded" />
                        <div className="w-32 h-7 bg-surface-container-highest rounded-lg" />
                    </div>
                ))}
            </div>

            <div className="bg-surface-container border border-surface-container-high rounded-2xl p-6 shadow-xl h-80 flex flex-col items-center justify-center gap-3">
                <Spinner size="lg" variant="primary" />
                <span className="text-xs text-on-surface-variant font-medium">Obliczanie raportu i prowizji zespołu...</span>
            </div>
        </div>
    );
}
