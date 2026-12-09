"use client";
import { BrandName } from "@/lib/ui/BrandMark";
import { useRef, useState } from "react";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { registerUser } from "@/app/actions/auth";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { notify } from "@/lib/ui/notify";
import Image from "next/image";

/**
 * Komponent RegisterPage renderuje stronę rejestracji użytkownika, umożliwiającą wprowadzenie danych osobowych, numeru telefonu, adresu e-mail oraz hasła. Formularz obsługuje walidację i przesyłanie danych do serwera, a także wyświetla komunikaty o błędach i sukcesie rejestracji. Użytkownik może również wybrać opcjonalne zgody marketingowe.
 * @returns Element JSX renderujący stronę rejestracji użytkownika.
 */
export default function RegisterPage() {
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const router = useRouter();
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const inFlight = useRef(false);

    async function handleSubmit(formData: FormData) {
        if (inFlight.current) return;
        inFlight.current = true;
        setIsSubmitting(true);
        setError(null);
        const loadingToast = notify.loading("Tworzenie profilu…");
        let result: Awaited<ReturnType<typeof registerUser>> | undefined;
        try {
            result = await registerUser(formData);
        } finally {
            notify.dismiss(loadingToast);
            inFlight.current = false;
            setIsSubmitting(false);
        }

        if (result?.error) {
            setError(result.error);
            notify.error("Nie udało się utworzyć konta.");
        } else if (result?.success) {
            notify.success("Konto założone. Możesz umówić pierwszą wizytę.", { duration: 5000 });
            router.push("/login");
        }
    }

    return (

        <div className="bg-background text-on-background font-body min-h-screen relative overflow-y-auto">

            <div className="absolute inset-0 z-0 opacity-20 pointer-events-none">
                <Image
                    alt="register background"
                    className="object-cover grayscale"
                    src="/images/register_bg.webp"
                    fill
                    priority
                    sizes="100vw"
                />
                <div className="absolute inset-0 bg-linear-to-b from-background via-transparent to-background"></div>
            </div>

            <div className="relative z-10 flex-1 flex items-center justify-center px-6 py-8 md:py-12">
                <div className="glass-panel w-full max-w-xl p-8 md:p-12 rounded-xl border border-outline-variant/10 shadow-2xl">

                    <div className="mb-10 text-center md:text-left">
                        <span className="font-label text-xs tracking-label text-primary uppercase mb-2 block">Rejestracja</span>
                        <h1 className="font-headline text-4xl md:text-5xl font-bold tracking-tight text-on-background mb-4">
                            Załóż konto we <BrandName className="italic" />
                        </h1>
                        <p className="text-on-surface-variant max-w-sm leading-relaxed mx-auto md:mx-0">Z kontem rezerwujesz online, przekładasz wizyty i widzisz ich historię.</p>
                    </div>
                    {error && (
                        <div role="alert" className="mb-6 p-4 bg-danger-bg border border-danger-border rounded-lg text-sm text-danger-fg">
                            {error}
                        </div>
                    )}
                    <form className="space-y-6" action={handleSubmit}>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="register-first-name" className="font-label text-xs uppercase tracking-[0.15em] text-on-surface-variant ml-1">Imię</label>
                                <input
                                    id="register-first-name"
                                    type="text"
                                    name="firstName"
                                    required
                                    placeholder="Jan"
                                    className="w-full bg-surface-container-highest border-none rounded-lg px-4 py-3 text-sm focus:ring-1 focus:ring-primary placeholder:text-on-surface-variant/20 transition-all font-medium tracking-wider text-on-surface"
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="register-last-name" className="font-label text-xs uppercase tracking-[0.15em] text-on-surface-variant ml-1">Nazwisko</label>
                                <input
                                    id="register-last-name"
                                    type="text"
                                    name="lastName"
                                    required
                                    placeholder="Kowalski"
                                    className="w-full bg-surface-container-highest border-none rounded-lg px-4 py-3 text-sm focus:ring-1 focus:ring-primary placeholder:text-on-surface-variant/20 transition-all font-medium tracking-wider text-on-surface"
                                />
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="font-label text-xs uppercase tracking-[0.15em] text-on-surface-variant ml-1">
                                Numer telefonu
                            </label>
                            <div className="flex gap-2">
                                <select
                                    name="phonePrefix"
                                    defaultValue="+48"
                                    aria-label="Numer kierunkowy"
                                    className="shrink-0 w-28 whitespace-nowrap bg-surface-container-highest border-none rounded-lg px-3 py-3 text-sm focus:ring-1 focus:ring-primary text-on-surface cursor-pointer font-medium"
                                >
                                    <option value="+48" className="bg-surface-container text-on-surface">+48 (PL)</option>
                                    <option value="+44" className="bg-surface-container text-on-surface">+44 (UK)</option>
                                    <option value="+49" className="bg-surface-container text-on-surface">+49 (DE)</option>
                                    <option value="+420" className="bg-surface-container text-on-surface">+420 (CZ)</option>
                                    <option value="+1" className="bg-surface-container text-on-surface">+1 (US)</option>
                                </select>

                                <input
                                    type="tel"
                                    name="phoneBody"
                                    required
                                    pattern="[0-9]{9,15}"
                                    title="Wpisz poprawny numer telefonu (same cyfry)"
                                    placeholder="600000000"
                                    aria-label="Numer telefonu"
                                    className="min-w-0 flex-1 w-full bg-surface-container-highest border-none rounded-lg px-4 py-3 text-sm focus:ring-1 focus:ring-primary placeholder:text-on-surface/20 transition-all text-on-surface"
                                />
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="register-email" className="font-label text-xs uppercase tracking-[0.15em] text-on-surface-variant ml-1">
                                Adres e-mail
                            </label>
                            <input
                                id="register-email"
                                name="email"
                                type="email"
                                required
                                placeholder="adres@domena.com"
                                className="w-full bg-surface-container-highest border-none rounded-lg px-4 py-3 text-sm focus:ring-1 focus:ring-primary placeholder:text-on-surface/20 transition-all text-on-surface"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="register-password" className="font-label text-xs uppercase tracking-[0.15em] text-on-surface-variant ml-1">
                                Hasło
                            </label>
                            <div className="relative">
                                <input
                                    id="register-password"
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    required
                                    placeholder="••••••••••••"
                                    className="w-full bg-surface-container-highest border-none rounded-lg px-4 py-3 text-sm focus:ring-1 focus:ring-primary placeholder:text-on-surface/20 transition-all text-on-surface pr-12"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    aria-label={showPassword ? "Ukryj hasło" : "Pokaż hasło"}
                                    aria-pressed={showPassword}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    {showPassword ? <EyeOff className="w-5 h-5" aria-hidden /> : <Eye className="w-5 h-5" aria-hidden />}
                                </button>
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="register-confirm-password" className="font-label text-xs uppercase tracking-[0.15em] text-on-surface-variant ml-1">
                                Powtórz hasło
                            </label>
                            <div className="relative">
                                <input
                                    id="register-confirm-password"
                                    name="confirmPassword"
                                    type={showConfirmPassword ? "text" : "password"}
                                    required
                                    placeholder="••••••••••••"
                                    className="w-full bg-surface-container-highest border-none rounded-lg px-4 py-3 text-sm focus:ring-1 focus:ring-primary placeholder:text-on-surface/20 transition-all text-on-surface pr-12"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    aria-label={showConfirmPassword ? "Ukryj hasło" : "Pokaż hasło"}
                                    aria-pressed={showConfirmPassword}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    {showConfirmPassword ? <EyeOff className="w-5 h-5" aria-hidden /> : <Eye className="w-5 h-5" aria-hidden />}
                                </button>
                            </div>
                        </div>

                        <fieldset className="flex flex-col gap-2 pt-2">
                            <legend className="font-label text-xs text-on-surface-variant ml-1 mb-1">Wiadomości e-mail (opcjonalnie)</legend>
                            <Checkbox
                                name="marketingEmail"
                                value="1"
                                label="Promocje i nowości"
                                description="Oferty salonu i Klubu VIP."
                                className="text-sm text-on-surface-variant"
                            />
                            <Checkbox
                                name="reviewEmail"
                                value="1"
                                label="Prośba o opinię po wizycie"
                                className="text-sm text-on-surface-variant"
                            />
                            <p className="text-xs text-on-surface-variant ml-1 pt-1">Przypomnienia o wizytach wysyłamy zawsze. Zgody zmienisz w profilu.</p>
                        </fieldset>

                        <div className="pt-4">
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                aria-busy={isSubmitting}
                                className="w-full disabled:opacity-60 disabled:cursor-not-allowed bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-label font-bold text-xs uppercase tracking-label py-4 rounded-xl transition-all cursor-pointer shadow-lg shadow-primary/10 flex items-center justify-center gap-2"
                            >
                                Utwórz konto
                                <ArrowRight className="w-4 h-4" />
                            </button>
                        </div>

                    </form>
                    <div className="mt-8 text-center">
                        <p className="text-on-surface-variant font-body text-sm">
                            Masz już konto?{" "}
                            <Link className="text-primary font-bold ml-1 hover:underline underline-offset-4 decoration-primary/30 transition-all" href="/login">
                                Zaloguj się
                            </Link>
                        </p>
                    </div>
                </div>
            </div>

        </div>
    )
}