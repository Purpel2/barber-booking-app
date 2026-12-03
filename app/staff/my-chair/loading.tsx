import { Spinner } from "@/lib/ui/Spinner";

/** Ładowanie stanowiska — szkielet w układzie kolejka | klient | dzień. */
export default function MyChairLoading() {
    return (
        <div className="max-w-400 mx-auto px-4 md:px-6 py-4 grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:grid-cols-[minmax(300px,360px)_minmax(0,720px)_minmax(280px,320px)] 2xl:grid-cols-[400px_minmax(0,800px)_360px] xl:justify-center" aria-busy="true" aria-label="Ładowanie stanowiska">
            <div className="h-96 rounded-2xl border border-outline-variant/30 bg-surface-container-low animate-pulse" />
            <div className="hidden md:flex h-96 rounded-2xl border border-outline-variant/30 bg-surface-container-low items-center justify-center">
                <Spinner size="lg" variant="primary" />
            </div>
            <div className="hidden xl:block h-96 rounded-2xl border border-outline-variant/30 bg-surface-container-low animate-pulse" />
        </div>
    );
}
