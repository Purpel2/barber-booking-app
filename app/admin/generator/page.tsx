import { notFound } from "next/navigation";
import { isDevEnvironment } from "@/lib/env/dev-guard";
import { getGeneratorData } from "./actions";
import AdminGeneratorClient from "./_components/AdminGeneratorClient";

export const metadata = {
    title: "Generator Danych Testowych",
    description: "Narzędzie deweloperskie do symulowania ruchu salonu, generowania wizyt i weryfikacji raportów.",
};

/**
 * Podstrona generatora i symulatora danych testowych (/admin/generator).
 * Pozwala administratorowi błyskawicznie zaludnić kalendarz, przetestować statystyki,
 * kary No-Show oraz historię transakcji z możliwością bezpiecznego wyczyszczenia.
 */
export default async function AdminGeneratorPage() {
    if (!isDevEnvironment()) {
        notFound();
    }

    const data = await getGeneratorData();

    return <AdminGeneratorClient initialData={data} />;
}
