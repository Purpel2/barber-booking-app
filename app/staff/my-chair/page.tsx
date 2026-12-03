import Link from "next/link";
import { Armchair, ArrowLeft } from "lucide-react";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { getChairDay } from "./actions";
import { ChairWorkspace } from "./_components/ChairWorkspace";
import { BTN_PRIMARY, BTN_SECONDARY, CARD } from "../_lib/ui";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Mój fotel",
    description: "Kolejka klientów, aktywna wizyta i narzędzia dnia przy fotelu.",
};

/** Stanowisko barbera „Mój fotel”: dane dnia z serwera, dalej odświeżane na żywo w przeglądarce. */
export default async function MyChairPage(props: { searchParams: Promise<{ barberId?: string; date?: string }> }) {
    const user = await assertStaffOrAdmin();
    const searchParams = await props.searchParams;
    const res = await getChairDay(searchParams.barberId, searchParams.date);

    if (!res.success || !res.data) {
        return (
            <main className="min-h-[60dvh] flex items-center justify-center p-4">
                <div className={`${CARD} max-w-md w-full p-6 text-center space-y-4`}>
                    <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                        <Armchair className="w-6 h-6" aria-hidden />
                    </div>
                    <h1 className="font-headline text-lg font-bold">Brak przypisanego fotela</h1>
                    <p className="text-sm text-on-surface-variant">{res.error || "Twoje konto nie ma jeszcze profilu barbera."}</p>
                    <div className="flex justify-center">
                        {user.role === "ADMIN" ? (
                            <Link href="/admin/staff" className={BTN_PRIMARY}>
                                Połącz barbera w panelu
                            </Link>
                        ) : (
                            <Link href="/" className={BTN_SECONDARY}>
                                <ArrowLeft className="w-4 h-4" aria-hidden /> Strona salonu
                            </Link>
                        )}
                    </div>
                </div>
            </main>
        );
    }

    return <ChairWorkspace initial={res.data} />;
}
