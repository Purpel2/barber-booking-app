import { NextResponse, type NextRequest } from "next/server";
import { safeInternalPath } from "@/lib/security/safe-redirect";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/admin/audit-logger";

/** Akceptuje tylko ścieżki względne w obrębie aplikacji (ochrona przed open redirect). */
function safeNext(raw: string | null): string {
    return safeInternalPath(raw, "/reset-password");
}

/**
 * Powrót z linków e-mail Supabase.
 * Obsługuje PKCE (`code`) i link z szablonu (`token_hash` + `type`), ustanawia sesję i przekierowuje na `next`.
 */
export async function GET(request: NextRequest) {
    const url = new URL(request.url);
    const next = safeNext(url.searchParams.get("next"));
    const code = url.searchParams.get("code");
    const tokenHash = url.searchParams.get("token_hash");
    const type = url.searchParams.get("type") as EmailOtpType | null;

    const supabase = await createClient();
    let ok = false;
    try {
        if (code) {
            ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
        } else if (tokenHash && type) {
            ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
        }
    } catch (err) {
        console.error("[auth/callback] Wymiana kodu nie powiodła się:", err);
    }

    if (ok) {
        try {
            const { data } = await supabase.auth.getUser();
            const authEmail = data.user?.email?.toLowerCase();
            if (data.user && authEmail) {
                const profile = await prisma.user.findUnique({ where: { id: data.user.id }, select: { email: true } });
                if (profile && profile.email?.toLowerCase() !== authEmail) {
                    await prisma.user.update({ where: { id: data.user.id }, data: { email: authEmail } });
                    await recordAuditLog({ userId: data.user.id, action: "EMAIL_CHANGED", entity: "User", entityId: data.user.id, oldValues: { email: profile.email }, newValues: { email: authEmail } });
                }
            }
        } catch (err) {
            console.error("[auth/callback] Synchronizacja adresu e-mail nieudana:", err);
        }
    }

    const fallback = type && type !== "recovery" ? "/login?error=link" : "/reset-password?error=link";
    const target = new URL(ok ? next : fallback, url.origin);
    return NextResponse.redirect(target);
}
