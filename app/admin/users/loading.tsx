/**
 * Stan ładowania (Skeleton) dla bazy klientów (/admin/users).
 */
export default function UsersLoading() {
    return (
        <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Ładowanie bazy klientów...">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-surface-container border border-surface-container-high shadow-xl">
                <div className="w-64 h-10 bg-surface-container-highest rounded-xl" />
                <div className="flex items-center gap-3">
                    <div className="w-32 h-10 bg-surface-container-highest rounded-xl" />
                    <div className="w-28 h-10 bg-primary/20 rounded-xl" />
                </div>
            </div>

            <div className="bg-surface-container border border-surface-container-high rounded-2xl shadow-xl overflow-hidden">
                <div className="p-4 border-b border-surface-container-high flex items-center justify-between">
                    <div className="w-40 h-5 bg-surface-container-highest rounded" />
                    <div className="w-20 h-4 bg-surface-container-highest/60 rounded" />
                </div>
                <div className="divide-y divide-surface-container-high/40">
                    {[...Array(6)].map((_, i) => (
                        <div key={i} className="p-4 flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-surface-container-highest shrink-0" />
                                <div className="space-y-1.5">
                                    <div className="w-36 h-3.5 bg-surface-container-highest rounded" />
                                    <div className="w-48 h-2.5 bg-surface-container-highest/60 rounded" />
                                </div>
                            </div>
                            <div className="hidden sm:block w-24 h-3 bg-surface-container-highest/60 rounded" />
                            <div className="w-16 h-6 bg-surface-container-highest rounded-md" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
