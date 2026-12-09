const RULES: Array<[RegExp, string]> = [
    [/invalid login credentials/i, "Błędny adres e-mail lub hasło."],
    [/email not confirmed/i, "Potwierdź adres e-mail – link wysłaliśmy w wiadomości powitalnej."],
    [/already (registered|been registered)|user already exists/i, "Ten adres e-mail jest już zarejestrowany. Zaloguj się albo odzyskaj hasło."],
    [/password should be at least|weak password|password is too weak/i, "Hasło jest za słabe – użyj co najmniej 8 znaków, w tym cyfry i litery."],
    [/rate limit|too many requests|over_email_send_rate_limit/i, "Za dużo prób. Spróbuj ponownie za kilka minut."],
    [/invalid email|unable to validate email/i, "Podaj poprawny adres e-mail."],
    [/signups? not allowed|signup is disabled/i, "Rejestracja jest chwilowo wyłączona."],
    [/user (is )?banned/i, "To konto jest zablokowane. Skontaktuj się z salonem."],
    [/should be different/i, "Nowe hasło musi różnić się od poprzedniego."],
];

/** Komunikat błędu Supabase Auth po polsku (domyślny, gdy błąd jest nieznany). */
export function supabaseAuthMessage(raw: string | null | undefined, fallback = "Nie udało się wykonać operacji. Spróbuj ponownie."): string {
    if (!raw) return fallback;
    for (const [re, msg] of RULES) if (re.test(raw)) return msg;
    return fallback;
}
