"use server";

import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { consumeStaffInvitation } from "@/lib/staff-invitations";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { createAdminClient } from "@/utils/supabase/admin";
import { validatePhone } from "@/lib/validation/phone";
import { restoreAbuseHistory } from "@/lib/clients/abuse-ledger";
import { checkRateLimits, clientIp } from "@/lib/security/rate-limit";
import { supabaseAuthMessage } from "@/lib/auth/supabase-errors";
import { uniqueBarberSlug } from "@/lib/barbers/slug-server";
import { revalidateBarberPages } from "@/lib/barbers/page-texts";
import { notifyUser, type UserNotice } from "@/lib/notifications/notify-user";

const WELCOME_NOTICE: UserNotice = {
    title: "Witaj we Fresh Cut!",
    message: "Konto jest gotowe. Zarezerwuj pierwszą wizytę albo sprawdź, co daje Klub VIP.",
    type: "ANNOUNCEMENT",
    linkUrl: "/reservations",
};

const MIN = 60_000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

/**
 * Funkcja registerUser przyjmuje dane formularza rejestracyjnego (FormData) i wykonuje proces rejestracji nowego użytkownika.
 * Najpierw pobiera wartości z formularza, takie jak email, hasło, potwierdzenie hasła, imię, nazwisko oraz numer telefonu.
 * Następnie sprawdza, czy wszystkie wymagane pola są wypełnione oraz czy hasła są zgodne i spełniają minimalne wymagania długości.
 * Jeśli wszystkie warunki są spełnione, funkcja tworzy nowego użytkownika w systemie uwierzytelniania Supabase, a następnie zapisuje dane użytkownika w bazie danych przy użyciu Prisma.
 * W przypadku wystąpienia błędów podczas rejestracji lub zapisu danych, funkcja zwraca odpowiedni komunikat o błędzie.
 * W przypadku powodzenia, funkcja zwraca informację o sukcesie rejestracji.
 * Automatycznie przypisuje rolę personelu (StaffRole), jeśli dla danego adresu email istnieje aktywne zaproszenie.
 */
export async function registerUser(formData: FormData) {
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");
    const firstName = String(formData.get("firstName") ?? "").trim();
    const lastName = String(formData.get("lastName") ?? "").trim();
    const inviteToken = formData.get("inviteToken") as string | null;
    const marketingEmail = formData.get("marketingEmail") === "1";
    const reviewEmail = formData.get("reviewEmail") === "1";

    if (!email || !password || !firstName || !lastName || !formData.get("phoneBody")) {
        return { error: "Wszystkie pola są wymagane!" };
    }
    if (!EMAIL_RE.test(email)) return { error: "Podaj poprawny adres e-mail." };
    if (password !== confirmPassword) return { error: "Hasła nie są identyczne!" };
    if (password.length < MIN_PASSWORD_LENGTH) return { error: `Hasło musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków!` };
    if (password.length > 72) return { error: "Hasło może mieć najwyżej 72 znaki." };
    if (firstName.length > 50 || lastName.length > 80) return { error: "Imię lub nazwisko jest za długie." };
    if (email.length > 254) return { error: "Adres e-mail jest za długi." };

    const phone = validatePhone(formData.get("phonePrefix") as string, formData.get("phoneBody") as string);
    if (!phone.ok) return { error: phone.error };

    const fullName = `${firstName} ${lastName}`;

    const limited = await checkRateLimits([{ scope: "register-ip", value: await clientIp(), limit: 5, windowMs: 60 * MIN }], "Za dużo rejestracji z tego adresu");
    if (limited) return { error: limited };

    try {
        const supabase = await createClient();
        const { data: authData, error: authError } = await supabase.auth.signUp({
            email,
            password,
            options: { data: { firstName, lastName, phonePrefix: phone.phonePrefix, phoneBody: phone.phoneBody } },
        });

        if (authError) {
            console.warn("[auth] signUp:", authError.message);
            return { error: supabaseAuthMessage(authError.message, "Nie udało się założyć konta. Spróbuj ponownie.") };
        }
        if (!authData.user) {
            return { error: "Coś poszło nie tak podczas rejestracji." };
        }
        if (Array.isArray(authData.user.identities) && authData.user.identities.length === 0) {
            return { error: "Ten adres e-mail jest już zarejestrowany. Zaloguj się albo odzyskaj hasło." };
        }
        const authUserId = authData.user.id;

        let joinedAsStaff = false;
        try {
            await prisma.$transaction(async (tx) => {
                const matchedInvite = await consumeStaffInvitation(email, inviteToken, tx);
                joinedAsStaff = Boolean(matchedInvite);
                const staffRoleId = matchedInvite ? matchedInvite.roleId : null;

                const newUser = await tx.user.create({
                    data: {
                        id: authUserId,
                        email,
                        firstName,
                        lastName,
                        fullName,
                        phonePrefix: phone.phonePrefix,
                        phoneBody: phone.phoneBody,
                        role: matchedInvite ? "STAFF" : "USER",
                        staffRoleId,
                        marketingEmailConsent: marketingEmail,
                        reviewEmailConsent: reviewEmail,
                        ...(marketingEmail || reviewEmail ? { marketingConsentAt: new Date(), marketingConsentSource: "REGISTER" } : {}),
                    },
                });

                if (matchedInvite && staffRoleId) {
                    const roleDoc = await tx.staffRole.findUnique({ where: { id: staffRoleId } });
                    if (roleDoc?.isProvider) {
                        await tx.barber.create({
                            data: {
                                userId: newUser.id,
                                name: fullName,
                                slug: await uniqueBarberSlug(fullName, tx),
                                role: matchedInvite.roleName || roleDoc.name || "Barber",
                                isActive: true,
                            },
                        });
                    }
                }
            });
        } catch (dbError) {
            console.error("[auth] Zapis profilu po rejestracji nieudany – wycofuję konto Supabase:", dbError);
            await supabase.auth.signOut().catch(() => undefined);
            const { error: delError } = await createAdminClient().auth.admin.deleteUser(authUserId).catch((e: unknown) => ({ error: e as Error }));
            if (delError) console.error("[auth] Nie udało się usunąć konta Supabase po błędzie rejestracji:", delError);
            const duplicate = dbError instanceof Error && /Unique constraint/i.test(dbError.message);
            return { error: duplicate ? "Konto z tym adresem e-mail już istnieje w salonie. Zaloguj się albo odzyskaj hasło." : "Wystąpił błąd serwera. Spróbuj ponownie później." };
        }

        await restoreAbuseHistory(authUserId, phone.phonePrefix, phone.phoneBody);
        if (inviteToken) revalidateBarberPages();
        await notifyUser(
            authUserId,
            joinedAsStaff
                ? { title: "Konto pracownika gotowe", message: "Masz dostęp do stanowiska barbera: grafik, wizyty i rozliczenia przy fotelu.", type: "ANNOUNCEMENT", linkUrl: "/staff" }
                : WELCOME_NOTICE
        );

        return { success: true };
    } catch (error) {
        console.error(error);
        return { error: "Wystąpił błąd serwera. Spróbuj ponownie później." };
    }
}

/**
 * Funkcja loginUser przyjmuje dane formularza logowania (FormData) i wykonuje proces logowania istniejącego użytkownika.
 * Najpierw pobiera wartości z formularza, takie jak email i hasło. Następnie sprawdza, czy wszystkie wymagane pola są wypełnione.
 * Jeśli wszystkie warunki są spełnione, funkcja loguje użytkownika w systemie uwierzytelniania Supabase.
 * W przypadku wystąpienia błędów podczas logowania lub pobierania danych użytkownika, funkcja zwraca odpowiedni komunikat o błędzie.
 * W przypadku powodzenia, funkcja zwraca informację o sukcesie logowania.
 */
export async function loginUser(formData: FormData) {
    const email = formData.get("email") as string;
    const password = formData.get("password") as string;

    if (!email || !password) {
        return { error: "Adres e-mail i hasło są wymagane!" };
    }

    const limited = await checkRateLimits(
        [
            { scope: "login-ip", value: await clientIp(), limit: 20, windowMs: 15 * MIN },
            { scope: "login-email", value: email.trim().toLowerCase(), limit: 10, windowMs: 15 * MIN },
        ],
        "Za dużo prób logowania"
    );
    if (limited) return { error: limited };

    try {
        const supabase = await createClient();
        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (error) {
            if (error.message !== "Invalid login credentials") console.warn("[auth] signIn:", error.message);
            return { error: supabaseAuthMessage(error.message, "Nie udało się zalogować. Spróbuj ponownie.") };
        }

        if (!data.user) {
            return { error: "Nie udało się pobrać danych użytkownika." };
        }

        const existingProfile = await prisma.user.findUnique({
            where: { id: data.user.id },
        });

        if (existingProfile?.isArchived) {
            await supabase.auth.signOut();
            return { error: "To konto zostało usunięte. Aby korzystać z salonu, załóż nowe konto." };
        }

        if (!existingProfile) {
            const meta = data.user.user_metadata || {};
            const firstName = meta.firstName || "Klient";
            const lastName = meta.lastName || "FreshCut";
            const phone = validatePhone(meta.phonePrefix, meta.phoneBody);

            await prisma.user.create({
                data: {
                    id: data.user.id,
                    email: data.user.email ?? email,
                    firstName: firstName,
                    lastName: lastName,
                    fullName: `${firstName} ${lastName}`,
                    phonePrefix: phone.ok ? phone.phonePrefix : "+48",
                    phoneBody: phone.ok ? phone.phoneBody : "",
                    role: "USER",
                },
            });
            await notifyUser(data.user.id, WELCOME_NOTICE);
            if (!phone.ok) return { success: true, redirectTo: "/profile/settings?uzupelnij=telefon" };
            await restoreAbuseHistory(data.user.id, phone.phonePrefix, phone.phoneBody);
        } else if (!existingProfile.phoneBody || existingProfile.phoneBody === "000000000") {
            return { success: true, redirectTo: "/profile/settings?uzupelnij=telefon" };
        }

        return { success: true };
    } catch (error) {
        console.error(error);
        return { error: "Wystąpił błąd serwera. Spróbuj ponownie później." };
    }
}

/**
 * Funkcja logoutUser wykonuje proces wylogowania obecnego użytkownika.
 * Pobiera klienta Supabase i wywołuje metodę signOut, która usuwa dane logowania z sesji.
 */
export async function logoutUser() {
    const supabase = await createClient();
    await supabase.auth.signOut();
}

/**
 * Pierwszy krok odzyskiwania hasła. Zawsze ten sam komunikat, niezależnie od tego, czy konto istnieje.
 * Link prowadzi przez /auth/callback na /reset-password.
 * W Supabase → Authentication → URL Configuration adres `<APP_URL>/auth/callback` musi być na liście Redirect URLs.
 */
export async function requestPasswordResetAction(formData: FormData): Promise<{ success: true; message: string } | { error: string }> {
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return { error: "Podaj poprawny adres e-mail." };

    const limited = await checkRateLimits(
        [
            { scope: "reset-ip", value: await clientIp(), limit: 5, windowMs: 60 * MIN },
            { scope: "reset-email", value: email, limit: 3, windowMs: 60 * MIN },
        ],
        "Za dużo próśb o reset hasła"
    );
    if (limited) return { error: limited };

    const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    try {
        const supabase = await createClient();
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${origin}/auth/callback?next=/reset-password`,
        });
        if (error) console.warn("[auth] resetPasswordForEmail:", error.message);
    } catch (err) {
        console.error("[auth] Błąd wysyłki linku resetu hasła:", err);
    }
    return { success: true, message: "Jeśli konto o tym adresie istnieje, wysłaliśmy link do ustawienia nowego hasła. Sprawdź skrzynkę (także folder spam)." };
}

/** Drugi krok odzyskiwania hasła. Wymaga sesji odzyskiwania ustanowionej przez /auth/callback. */
export async function updatePasswordAction(formData: FormData): Promise<{ success: true } | { error: string }> {
    const password = String(formData.get("password") ?? "");
    const confirm = String(formData.get("confirmPassword") ?? "");
    if (password.length < MIN_PASSWORD_LENGTH) return { error: `Hasło musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków.` };
    if (password !== confirm) return { error: "Hasła nie są identyczne." };

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: "Link wygasł lub został już użyty. Poproś o nowy link." };

    const profile = await prisma.user.findUnique({ where: { id: user.id }, select: { isArchived: true } });
    if (profile?.isArchived) {
        await supabase.auth.signOut();
        return { error: "To konto zostało usunięte." };
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { error: error.message.includes("different") ? "Nowe hasło musi różnić się od poprzedniego." : "Nie udało się zmienić hasła. Spróbuj ponownie." };

    await recordAuditLog({ userId: user.id, action: "PASSWORD_RESET_COMPLETED", entity: "User", entityId: user.id });
    return { success: true };
}
