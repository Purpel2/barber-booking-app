"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { updatePasswordAction } from "@/app/actions/auth";
import { notify } from "@/lib/ui/notify";
import { AuthCardShell, authInputClass, authLabelClass, authSubmitClass } from "@/app/components/auth/AuthCardShell";

const MIN = 8;

/** Drugi krok odzyskiwania hasła: ustawienie nowego hasła w sesji odzyskiwania z /auth/callback. */
function ResetPasswordForm() {
    const router = useRouter();
    const linkError = useSearchParams().get("error");
    const [pending, setPending] = useState(false);
    const [show, setShow] = useState(false);
    const [error, setError] = useState<string | null>(
        linkError ? "Link wygasł lub jest nieprawidłowy. Poproś o nowy link." : null,
    );

    async function handleSubmit(formData: FormData) {
        if (pending) return;
        const password = String(formData.get("password") ?? "");
        if (password.length < MIN) return setError(`Hasło musi mieć co najmniej ${MIN} znaków.`);
        if (password !== String(formData.get("confirmPassword") ?? "")) return setError("Hasła nie są identyczne.");
        setPending(true);
        setError(null);
        const res = await updatePasswordAction(formData);
        setPending(false);
        if ("error" in res) return setError(res.error);
        notify.success("Hasło zostało zmienione.");
        router.push("/profile");
        router.refresh();
    }

    return (
        <AuthCardShell title="Ustaw nowe hasło" subtitle={`Hasło musi mieć co najmniej ${MIN} znaków.`}>
            {error && (
                <div role="alert" className="mb-6 p-4 bg-danger-bg border border-danger-border rounded-lg text-sm text-danger-fg">
                    {error}{" "}
                    {linkError && <Link href="/forgot-password" className="underline font-semibold">Wyślij nowy link</Link>}
                </div>
            )}
            <form className="space-y-6" action={handleSubmit}>
                <div className="space-y-2">
                    <label htmlFor="reset-password" className={authLabelClass}>Nowe hasło</label>
                    <div className="relative">
                        <input id="reset-password" name="password" type={show ? "text" : "password"} autoComplete="new-password" required minLength={MIN} aria-describedby="reset-password-hint" className={`${authInputClass} pr-12`} />
                        <button
                            type="button"
                            onClick={() => setShow((v) => !v)}
                            aria-label={show ? "Ukryj hasło" : "Pokaż hasło"}
                            aria-pressed={show}
                            className="absolute right-1 top-1/2 -translate-y-1/2 min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            {show ? <EyeOff className="w-5 h-5" aria-hidden /> : <Eye className="w-5 h-5" aria-hidden />}
                        </button>
                    </div>
                    <p id="reset-password-hint" className="text-xs text-on-surface-variant ml-1">Minimum {MIN} znaków.</p>
                </div>
                <div className="space-y-2">
                    <label htmlFor="reset-password-confirm" className={authLabelClass}>Powtórz hasło</label>
                    <input id="reset-password-confirm" name="confirmPassword" type={show ? "text" : "password"} autoComplete="new-password" required minLength={MIN} className={authInputClass} />
                </div>
                <button type="submit" disabled={pending} className={authSubmitClass}>
                    {pending ? <><Loader2 className="w-5 h-5 animate-spin" aria-hidden /><span>ZAPISYWANIE...</span></> : <span>ZAPISZ HASŁO</span>}
                </button>
            </form>
        </AuthCardShell>
    );
}

/**
 * Komponent ResetPasswordPage renderuje stronę umożliwiającą użytkownikowi ustawienie nowego hasła w procesie odzyskiwania hasła. Formularz obsługuje walidację hasła, weryfikację zgodności haseł oraz przesyłanie danych do serwera. W przypadku błędów lub wygasłego linku, wyświetlane są odpowiednie komunikaty. Po pomyślnym ustawieniu hasła użytkownik zostaje przekierowany do strony profilu.
 * @returns Element JSX renderujący stronę ustawiania nowego hasła.
 */
export default function ResetPasswordPage() {
    return (
        <Suspense fallback={null}>
            <ResetPasswordForm />
        </Suspense>
    );
}
