import { cache } from "react";
import { redirect, unstable_rethrow } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { prisma } from "@/lib/prisma";
import type { Permission, Role } from "@prisma/client";
import { hasPermission, type CurrentUserWithStaff } from "./has-permission";

export type { Permission, Role, CurrentUserWithStaff };
export { hasPermission };
export { ForbiddenError, isForbiddenError, FORBIDDEN_DIGEST_PREFIX } from "./forbidden-error";
import { ForbiddenError } from "./forbidden-error";

/**
 * Pobiera profil aktualnie zalogowanego użytkownika wraz z rolą i uprawnieniami.
 * Korzysta z mechanizmu React Cache w celu unikania zduplikowanych zapytań SQL podczas jednego renderu.
 */
export const getCurrentAuthUser = cache(async (): Promise<CurrentUserWithStaff | null> => {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return null;
        }

        const dbUser = await prisma.user.findUnique({
            where: { id: authUser.id },
            select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                fullName: true,
                avatarUrl: true,
                role: true,
                isBlocked: true,
                isArchived: true,
                customPermissions: true,
                staffRole: {
                    select: {
                        id: true,
                        name: true,
                        isProvider: true,
                        color: true,
                        permissions: true,
                    },
                },
                barber: {
                    select: {
                        id: true,
                        name: true,
                        role: true,
                        imageUrl: true,
                        breakStartMinute: true,
                        breakEndMinute: true,
                    },
                },
            },
        });

        if (!dbUser || dbUser.isArchived) {
            return null;
        }

        return dbUser as CurrentUserWithStaff;
    } catch (error) {
        unstable_rethrow(error);
        console.error("Błąd podczas pobierania danych zalogowanego użytkownika:", error);
        return null;
    }
});

/**
 * Weryfikuje, czy aktualnie zalogowany użytkownik jest administratorem (ADMIN).
 * Jeśli nie, automatycznie przekierowuje go na odpowiednią podstronę lub rzuca błąd.
 */
export async function assertAdmin(): Promise<CurrentUserWithStaff> {
    const user = await getCurrentAuthUser();

    if (!user) {
        redirect("/login?redirect=/admin");
    }

    if (user.role !== "ADMIN") {
        redirect("/");
    }

    return user;
}

/**
 * Weryfikuje, czy aktualnie zalogowany użytkownik jest pracownikiem (STAFF) lub administratorem (ADMIN).
 */
export async function assertStaffOrAdmin(): Promise<CurrentUserWithStaff> {
    const user = await getCurrentAuthUser();

    if (!user) {
        redirect("/login?redirect=/staff");
    }

    if (user.role !== "ADMIN" && user.role !== "STAFF") {
        redirect("/");
    }

    return user;
}

/**
 * Weryfikuje, czy użytkownik posiada konkretne uprawnienie biznesowe.
 * Rzuca wyjątek, jeśli użytkownik nie ma prawa do wykonania danej akcji.
 */
export async function assertPermission(permission: Permission): Promise<CurrentUserWithStaff> {
    const user = await getCurrentAuthUser();

    if (!user) {
        redirect("/login?redirect=/admin");
    }

    if (!hasPermission(user, permission)) {
        throw new ForbiddenError(permission);
    }

    return user;
}

/**
 * Ochrona stron serwerowych panelu: przekierowuje na /admin/brak-dostepu, zanim strona zacznie ładować dane.
 * Wywoływać jako pierwszą instrukcję w `page.tsx`. Samo rzucenie ForbiddenError pokazałoby w produkcji ogólny ekran błędu.
 */
export async function requirePagePermission(permission: Permission | Permission[], returnTo = "/admin"): Promise<CurrentUserWithStaff> {
    const user = await getCurrentAuthUser();
    if (!user) redirect(`/login?redirect=${encodeURIComponent(returnTo)}`);
    const allowed = Array.isArray(permission)
        ? permission.some((p) => hasPermission(user, p))
        : hasPermission(user, permission);
    if (!allowed) redirect("/admin/brak-dostepu");
    return user;
}
