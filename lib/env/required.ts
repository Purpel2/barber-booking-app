export const REQUIRED_IN_PRODUCTION = [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "CRON_SECRET",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_APP_URL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY",
    "DATABASE_URL",
] as const;

export const OPTIONAL_CHANNELS: Record<string, string> = {
    RESEND_API_KEY: "e-maile transakcyjne i kampanie nie zostaną wysłane (status NOT_CONFIGURED w dzienniku doręczeń)",
    RESEND_WEBHOOK_SECRET: "statusy doręczeń e-mail (doręczony / odbity / spam) nie będą aktualizowane",
};

export interface EnvReport {
    missingRequired: string[];
    warnings: string[];
}

const isSet = (env: Record<string, string | undefined>, key: string) => Boolean(env[key]?.trim());

/** Czysta funkcja raportu — testowalna bez modyfikowania process.env. */
export function checkEnvironment(env: Record<string, string | undefined> = process.env): EnvReport {
    const production = env.NODE_ENV === "production";
    const missingRequired = production ? REQUIRED_IN_PRODUCTION.filter((k) => !isSet(env, k)) : [];
    const warnings = Object.entries(OPTIONAL_CHANNELS)
        .filter(([k]) => !isSet(env, k))
        .map(([k, effect]) => `${k} nie jest ustawiony: ${effect}.`);
    if (production && isSet(env, "NEXT_PUBLIC_APP_URL") && !/^https:\/\//.test(env.NEXT_PUBLIC_APP_URL!)) {
        warnings.push("NEXT_PUBLIC_APP_URL nie zaczyna się od https:// — linki w e-mailach i powrót ze Stripe mogą nie działać.");
    }
    return { missingRequired, warnings };
}

/** Wywoływane z instrumentation.ts: rzuca w produkcji, gdy brakuje zmiennych krytycznych. */
export function assertEnvironment(env: Record<string, string | undefined> = process.env): EnvReport {
    const report = checkEnvironment(env);
    for (const w of report.warnings) console.warn(`[env] ${w}`);
    if (report.missingRequired.length > 0) {
        throw new Error(`[env] Brak wymaganych zmiennych środowiskowych w produkcji: ${report.missingRequired.join(", ")}`);
    }
    return report;
}
