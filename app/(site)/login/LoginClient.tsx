"use client";

import { useState, useEffect, useRef } from "react";
import { Eye, EyeOff, ArrowRight, Loader2, KeyRound } from "lucide-react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { loginUser } from "@/app/actions/auth";
import { notify } from "@/lib/ui/notify";
import Image from "next/image";
import { safeInternalPath } from "@/lib/security/safe-redirect";
import type { DemoAccount } from "@/lib/auth/demo-accounts";

/**
 * Formularz logowania: e-mail i hasło, komunikaty błędów, przekierowanie po zalogowaniu, linki do odzyskiwania hasła i rejestracji.
 * Gdy salon włączył konta testowe, nad formularzem są przyciski, które wypełniają dane logowania wybranego konta.
 */
export default function LoginClient({ demoAccounts }: { demoAccounts: DemoAccount[] }) {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const inFlight = useRef(false);
    const emailRef = useRef<HTMLInputElement>(null);
    const passwordRef = useRef<HTMLInputElement>(null);
    const searchParams = useSearchParams();

    const rawRedirect = searchParams.get("redirect");
    const targetUrl = safeInternalPath(rawRedirect, "/");

    useEffect(() => {
        router.prefetch(targetUrl);
    }, [router, targetUrl]);

    function fillDemoAccount(account: DemoAccount) {
        if (emailRef.current) emailRef.current.value = account.email;
        if (passwordRef.current) passwordRef.current.value = account.password;
        setError(null);
        passwordRef.current?.focus();
    }

    async function handleSubmit(formData: FormData) {
        if (inFlight.current) return;
        inFlight.current = true;
        setIsLoading(true);
        setError(null);

        const loadingToast = notify.loading("Sprawdzanie danych…");
        let result: Awaited<ReturnType<typeof loginUser>> | undefined;
        try {
            result = await loginUser(formData);
        } catch (err) {
            inFlight.current = false;
            setIsLoading(false);
            throw err;
        } finally {
            notify.dismiss(loadingToast);
        }

        if (result?.error) {
            inFlight.current = false;
            setError(result.error);
            setIsLoading(false);
        } else if (result?.success) {
            const completeProfile = "redirectTo" in result && typeof result.redirectTo === "string" ? result.redirectTo : null;
            notify.success(completeProfile ? "Zalogowano. Uzupełnij numer telefonu, aby rezerwować wizyty." : "Zalogowano pomyślnie!", { duration: 3500 });
            router.push(completeProfile ?? targetUrl);
            router.refresh();
        }
    }
    return (
        <div className="bg-background text-on-background font-body relative flex-1 flex flex-col justify-center items-center selection:bg-primary selection:text-on-primary w-full overflow-hidden">
            <div className="absolute inset-0 z-0 pointer-events-none">
                <div className="absolute inset-0 bg-linear-to-b from-background/40 via-background/80 to-background z-10"></div>
                <Image
                    alt="login background"
                    src="/images/login_bg.webp"
                    fill
                    priority
                    sizes="100vw"
                    className="object-cover filter grayscale brightness-[0.3]"
                />
            </div>

            <div className="relative z-20 w-full flex flex-col items-center justify-center px-4 py-8">
                <div className="w-full max-w-md flex flex-col items-center">

                    <header className="mb-8 text-center">
                        <h1 className="font-headline text-4xl md:text-5xl font-extrabold tracking-[0.3em] text-primary mb-2">
                            Fresh Cut
                        </h1>
                        <p className="font-label text-xs md:text-xs uppercase tracking-[0.2em] text-on-surface-variant">
                            Barbershop
                        </p>
                    </header>

                    <div className="w-full glass-panel rounded-xl p-8 md:p-10 shadow-[0_32px_64px_-12px_rgba(0,0,0,0.6)] border border-outline-variant/10">
                        {demoAccounts.length > 0 && (
                            <div className="mb-8 p-4 rounded-xl border border-primary/30 bg-primary/5">
                                <p className="flex items-center gap-2 font-label text-xs uppercase tracking-widest text-primary mb-3">
                                    <KeyRound className="w-4 h-4" aria-hidden />
                                    Konta testowe
                                </p>
                                <div className="grid grid-cols-3 gap-2">
                                    {demoAccounts.map((account) => (
                                        <button
                                            key={account.email}
                                            type="button"
                                            onClick={() => fillDemoAccount(account)}
                                            aria-label={`Wypełnij dane konta testowego: ${account.label}`}
                                            className="min-h-11 rounded-xl bg-surface-container-highest text-on-surface text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            {account.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div className="mb-8">
                            <h2 className="font-headline text-2xl font-bold text-on-surface mb-2">
                                Witaj!
                            </h2>
                            <p className="text-on-surface-variant text-sm">
                                Zaloguj się, żeby umówić wizytę i zobaczyć swoje rezerwacje.
                            </p>
                        </div>

                        {error && (
                            <div role="alert" className="mb-6 p-4 bg-danger-bg border border-danger-border rounded-lg text-sm text-danger-fg">
                                {error}
                            </div>
                        )}

                        <form className="space-y-6" action={handleSubmit}>
                            <div className="space-y-2">
                                <label htmlFor="login-email" className="font-label text-xs uppercase tracking-widest text-on-surface-variant ml-1">
                                    Adres e-mail
                                </label>
                                <div className="relative">
                                    <input
                                        ref={emailRef}
                                        id="login-email"
                                        name="email"
                                        type="email"
                                        autoComplete="email"
                                        required
                                        placeholder="adres@domena.com"
                                        className="w-full bg-surface-container-highest border-none rounded-lg py-4 px-4 text-on-surface placeholder:text-outline/50 focus:ring-1 focus:ring-primary transition-all duration-300"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <div className="flex justify-between items-end ml-1">
                                    <label htmlFor="login-password" className="font-label text-xs uppercase tracking-widest text-on-surface-variant">
                                        Hasło
                                    </label>
                                    <Link className="text-xs uppercase tracking-widest text-primary hover:text-primary-fixed-dim transition-colors" href="/forgot-password">
                                        Nie pamiętasz hasła?
                                    </Link>
                                </div>
                                <div className="relative">
                                    <input
                                        ref={passwordRef}
                                        id="login-password"
                                        name="password"
                                        type={showPassword ? "text" : "password"}
                                        autoComplete="current-password"
                                        required
                                        placeholder="••••••••"
                                        className="w-full bg-surface-container-highest border-none rounded-lg py-4 pl-4 pr-12 text-on-surface placeholder:text-outline/50 focus:ring-1 focus:ring-primary transition-all duration-300"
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

                            <button
                                disabled={isLoading}
                                className="w-full bg-primary hover:bg-surface-tint disabled:opacity-60 disabled:cursor-not-allowed text-on-primary font-headline font-bold py-4 rounded-lg shadow-lg shadow-primary/10 transition-all duration-300 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
                                type="submit"
                            >
                                {isLoading ? (
                                    <>
                                        <span>LOGOWANIE...</span>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    </>
                                ) : (
                                    <>
                                        <span>ZALOGUJ SIĘ</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        </form>

                    </div>

                    <div className="mt-8 text-center">
                        <p className="text-on-surface-variant font-body text-sm">
                            Nie masz konta?{" "}
                            <Link className="text-primary font-bold ml-1 hover:underline underline-offset-4 decoration-primary/30 transition-all" href="/register">
                                Zarejestruj się
                            </Link>
                        </p>
                    </div>

                </div>
            </div>
        </div>
    );
}