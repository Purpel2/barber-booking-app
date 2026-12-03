import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

/** Klient Supabase z kluczem service role (operacje auth.admin); tylko po stronie serwera. */
export function createAdminClient(): SupabaseClient {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error("Brak NEXT_PUBLIC_SUPABASE_URL lub SUPABASE_SERVICE_ROLE_KEY — operacje auth.admin niedostępne.");
    }
    cached ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return cached;
}
