import { BrandName } from "@/lib/ui/BrandMark";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { optOutByToken, updateConsentByToken } from "@/lib/marketing/audiences";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";

export const metadata = {
    title: "Rezygnacja z wiadomości",
    robots: { index: false },
};

interface PageProps {
    params: Promise<{ token: string }>;
    searchParams: Promise<{ done?: string }>;
}

/**
 * Strona linku „wypisz się” z e-maili marketingowych (także „Wypisz ze wszystkich”).
 * Zmiana wymaga kliknięcia (POST), więc skanery linków w skrzynkach nie zmienią zgód samym otwarciem strony.
 */
export default async function UnsubscribePage({ params, searchParams }: PageProps) {
    const { token } = await params;
    const { done } = await searchParams;
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) notFound();

    const user = await prisma.user.findUnique({
        where: { unsubscribeToken: token },
        select: { firstName: true, marketingOptOutAt: true, marketingEmailConsent: true, reviewEmailConsent: true },
    });
    if (!user) notFound();

    async function savePreferences(formData: FormData) {
        "use server";
        await updateConsentByToken(token, { email: formData.get("email") === "on", review: formData.get("review") === "on" });
        redirect(`/u/${token}?done=saved`);
    }

    async function unsubscribeAll() {
        "use server";
        await optOutByToken(token);
        redirect(`/u/${token}?done=all`);
    }

    const email = user.marketingEmailConsent && !user.marketingOptOutAt;
    const review = user.reviewEmailConsent && !user.marketingOptOutAt;
    const notice =
        done === "all"
            ? "Wypisaliśmy Cię ze wszystkich wiadomości marketingowych."
            : done === "saved"
              ? "Zapisaliśmy Twoje preferencje."
              : null;

    const box = "w-full rounded-xl border border-surface-container-high bg-surface-input p-3 text-left";

    return (
        <div className="min-h-[60dvh] flex items-center justify-center px-4 py-16">
            <div className="max-w-md w-full rounded-2xl border border-surface-container-high bg-surface-container p-6 space-y-5">
                <div className="text-center space-y-1">
                    <h1 className="text-lg font-bold text-on-surface">Wiadomości od <BrandName /></h1>
                    <p className="text-sm text-on-surface-variant">
                        {user.firstName ? `${user.firstName}, w` : "W"}ybierz, jakie wiadomości marketingowe chcesz dostawać. Przypomnienia i potwierdzenia wizyt są wysyłane zawsze.
                    </p>
                </div>

                {notice && (
                    <p role="status" className="rounded-xl border border-success-border bg-success-bg p-3 text-sm text-success-fg text-center">
                        {notice}
                    </p>
                )}

                <form action={savePreferences} className="space-y-3">
                    <fieldset className="space-y-2">
                        <legend className="sr-only">Kanały wiadomości marketingowych</legend>
                        <Checkbox name="email" defaultChecked={email} label="Oferty i nowości" description="Promocje, nowe usługi i nowości Klubu VIP" className={box} />
                        <Checkbox name="review" defaultChecked={review} label="Prośba o opinię po wizycie" description="Jeden e-mail po wizycie, nie częściej niż co pół roku" className={box} />
                    </fieldset>
                    <button
                        type="submit"
                        className="inline-flex w-full min-h-11 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors items-center justify-center"
                    >
                        Zapisz preferencje
                    </button>
                </form>

                <form action={unsubscribeAll}>
                    <button
                        type="submit"
                        className="w-full min-h-11 rounded-xl border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        Wypisz ze wszystkich
                    </button>
                </form>
            </div>
        </div>
    );
}
