import { Spinner } from "@/lib/ui/Spinner";

/**
 * Stan ładowania (Skeleton) dla głównego pulpitu administratora (/admin).
 */
export default function AdminDashboardLoading() {
    return (
        <div className="space-y-8 animate-pulse" aria-busy="true" aria-label="Ładowanie pulpitu...">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-surface-container-high/60">
                <div className="space-y-2">
                    <div className="w-48 h-7 bg-surface-container-high rounded-xl" />
                    <div className="w-72 h-4 bg-surface-container rounded-lg" />
                </div>
                <div className="w-36 h-10 bg-surface-container-high rounded-xl shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[...Array(4)].map((_, i) => (
                    <div
                        key={i}
                        className="bg-surface-container border border-surface-container-high rounded-2xl p-5 shadow-xl space-y-3"
                    >
                        <div className="flex items-center justify-between">
                            <div className="w-24 h-3 bg-surface-container-highest rounded" />
                            <div className="w-8 h-8 rounded-xl bg-surface-container-highest" />
                        </div>
                        <div className="w-32 h-8 bg-surface-container-highest rounded-lg" />
                        <div className="w-40 h-3 bg-surface-container-highest/60 rounded" />
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-surface-container border border-surface-container-high rounded-2xl p-6 shadow-xl space-y-4">
                    <div className="w-40 h-5 bg-surface-container-highest rounded" />
                    <div className="h-64 bg-surface-container-high/40 rounded-xl flex items-center justify-center">
                        <Spinner size="md" variant="primary" />
                    </div>
                </div>

                <div className="bg-surface-container border border-surface-container-high rounded-2xl p-6 shadow-xl space-y-4">
                    <div className="w-36 h-5 bg-surface-container-highest rounded" />
                    <div className="space-y-3 pt-2">
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="flex items-center gap-3 p-2 rounded-xl bg-surface-container-high/40">
                                <div className="w-9 h-9 rounded-xl bg-surface-container-highest shrink-0" />
                                <div className="space-y-1.5 flex-1">
                                    <div className="w-24 h-3 bg-surface-container-highest rounded" />
                                    <div className="w-16 h-2.5 bg-surface-container-highest/60 rounded" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
