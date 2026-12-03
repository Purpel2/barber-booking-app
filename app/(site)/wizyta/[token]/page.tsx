import { notFound } from "next/navigation";
import { getOfferViewAction } from "../actions";
import { OfferClient } from "./OfferClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Zmiana terminu wizyty", robots: { index: false, follow: false } };

/** Link z e-maila / powiadomienia po zmianie grafiku salonu: nowy termin albo odwołanie ze zwrotem. */
export default async function ChangeOfferPage(props: { params: Promise<{ token: string }> }) {
    const { token } = await props.params;
    const view = await getOfferViewAction(token);
    if (!view) notFound();
    return (
        <div className="max-w-2xl mx-auto px-4 py-10 sm:py-14 text-on-surface">
            <OfferClient token={token} initial={view} />
        </div>
    );
}
