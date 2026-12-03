import Link from "next/link";
import { Armchair } from "lucide-react";
import { getChairDay } from "../my-chair/actions";
import { FocusChair } from "./_components/FocusChair";
import { BTN_SECONDARY, CARD } from "../_lib/ui";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Tryb fotela",
    description: "Pełnoekranowy widok przy fotelu: bieżący klient, kolejka i jedna główna akcja.",
};

/**
 * Tryb fotela: pełny ekran poza powłoką stanowiska, zawsze dzień dzisiejszy.
 * Te same dane i akcje serwerowe co „Mój fotel”.
 */
export default async function FocusChairPage(props: { searchParams: Promise<{ barberId?: string }> }) {
    const sp = await props.searchParams;
    const res = await getChairDay(sp.barberId);

    if (!res.success || !res.data) {
        return (
            <main className="min-h-dvh flex items-center justify-center p-4 bg-background text-on-surface">
                <div className={`${CARD} max-w-md w-full p-6 text-center space-y-4`}>
                    <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                        <Armchair className="w-6 h-6" aria-hidden />
                    </div>
                    <h1 className="font-headline text-lg font-bold">Tryb fotela niedostępny</h1>
                    <p className="text-sm text-on-surface-variant">{res.error || "Twoje konto nie ma profilu barbera."}</p>
                    <Link href="/staff/my-chair" className={BTN_SECONDARY}>
                        Wróć do stanowiska
                    </Link>
                </div>
            </main>
        );
    }

    return <FocusChair initial={res.data} />;
}
