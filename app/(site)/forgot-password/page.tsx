"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { requestPasswordResetAction } from "@/app/actions/auth";
import { AuthCardShell, authInputClass, authLabelClass, authSubmitClass } from "@/app/components/auth/AuthCardShell";

/** Pierwszy krok odzyskiwania hasła. Komunikat jest zawsze ten sam, niezależnie od tego, czy konto istnieje. */
export default function ForgotPasswordPage() {
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState<string | null>(null);

    async function handleSubmit(formData: FormData) {
        if (pending) return;
        setPending(true);
        setError(null);
        const res = await requestPasswordResetAction(formData);
        setPending(false);
        if ("error" in res) setError(res.error);
        else setSent(res.message);
    }

    return (
        <AuthCardShell title="Nie pamiętasz hasła?" subtitle="Podaj adres e-mail konta — wyślemy link do ustawienia nowego hasła.">
            {sent ? (
                <div className="space-y-6">
                    <div role="status" className="p-4 bg-success-bg border border-success-border rounded-lg text-sm text-success-fg">{sent}</div>
                    <Link href="/login" className={authSubmitClass}>Wróć do logowania</Link>
                </div>
            ) : (
                <>
                    {error && (
                        <div role="alert" className="mb-6 p-4 bg-danger-bg border border-danger-border rounded-lg text-sm text-danger-fg">{error}</div>
                    )}
                    <form className="space-y-6" action={handleSubmit} noValidate={false}>
                        <div className="space-y-2">
                            <label htmlFor="forgot-email" className={authLabelClass}>Adres e-mail</label>
                            <input id="forgot-email" name="email" type="email" autoComplete="email" required placeholder="adres@domena.com" className={authInputClass} />
                        </div>
                        <button type="submit" disabled={pending} className={authSubmitClass}>
                            {pending ? <><Loader2 className="w-5 h-5 animate-spin" aria-hidden /><span>WYSYŁANIE...</span></> : <span>WYŚLIJ LINK</span>}
                        </button>
                    </form>
                    <p className="mt-8 text-center text-sm text-on-surface-variant">
                        Pamiętasz hasło?{" "}
                        <Link href="/login" className="text-primary hover:text-primary-fixed-dim font-semibold underline-offset-4 hover:underline">Zaloguj się</Link>
                    </p>
                </>
            )}
        </AuthCardShell>
    );
}
