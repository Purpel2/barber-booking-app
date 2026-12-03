import { getMyPortfolio } from "./actions";
import { PortfolioManager } from "./_components/PortfolioManager";
import { CARD, SECTION_LABEL } from "../_lib/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Moje portfolio" };

/** Portfolio barbera: wgrywanie zdjęć prac; publikuje je salon w CMS. */
export default async function StaffPortfolioPage() {
    const res = await getMyPortfolio();
    return (
        <main className="max-w-5xl mx-auto px-4 md:px-6 py-6 space-y-5">
            <div>
                <p className={SECTION_LABEL}>Stanowisko</p>
                <h1 className="font-headline text-2xl font-black">Moje portfolio</h1>
                <p className="text-sm text-on-surface-variant mt-1">
                    Dodaj zdjęcie prosto z fotela. Salon sprawdza i publikuje je na stronie /portfolio z Twoim imieniem. Pytania klientów o fryzury obsługuje recepcja.
                </p>
            </div>
            {res.error ? <div className={`${CARD} p-6 text-sm text-on-surface-variant`}>{res.error}</div> : <PortfolioManager initialItems={res.items} />}
        </main>
    );
}
