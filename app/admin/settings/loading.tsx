/**
 * Stan ładowania (Skeleton) dla ustawień salonu (/admin/settings).
 */
export default function SettingsLoading() {
    return (
        <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Ładowanie ustawień...">
            <div className="flex items-center gap-3 pb-6 border-b border-surface-container-high/60">
                <div className="w-56 h-8 bg-surface-container-high rounded-xl" />
            </div>

            <div className="flex gap-2 overflow-x-auto pb-2">
                {[...Array(6)].map((_, i) => (
                    <div key={i} className="w-28 h-9 rounded-xl bg-surface-container-high shrink-0" />
                ))}
            </div>

            <div className="bg-surface-container border border-surface-container-high rounded-2xl p-6 shadow-xl space-y-5">
                <div className="w-40 h-5 bg-surface-container-highest rounded" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[...Array(4)].map((_, i) => (
                        <div key={i} className="space-y-2">
                            <div className="w-24 h-3 bg-surface-container-highest rounded" />
                            <div className="w-full h-11 bg-surface-container-high rounded-xl" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
