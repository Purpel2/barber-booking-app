import type { Permission } from "@prisma/client";

export const FORBIDDEN_DIGEST_PREFIX = "FORBIDDEN";

/**
 * Odmowa dostępu rzucana przez `assertPermission`.
 * Plik bez zależności serwerowych, więc można go importować w komponentach klienckich (error.tsx).
 */
export class ForbiddenError extends Error {
    readonly permission: Permission;
    readonly digest: string;

    constructor(permission: Permission) {
        super(`Brak wymaganych uprawnień: ${permission}`);
        this.name = "ForbiddenError";
        this.permission = permission;
        this.digest = `${FORBIDDEN_DIGEST_PREFIX}:${permission}`;
    }
}

/**
 * Rozpoznaje odmowę dostępu także po serializacji przez granicę serwer → klient
 * (instancja klasy nie przechodzi – sprawdzamy nazwę, digest i treść).
 */
export function isForbiddenError(err: unknown): boolean {
    if (err instanceof ForbiddenError) return true;
    if (!err || typeof err !== "object") return false;
    const e = err as { name?: string; message?: string; digest?: string };
    return (
        e.name === "ForbiddenError" ||
        Boolean(e.digest?.startsWith(FORBIDDEN_DIGEST_PREFIX)) ||
        Boolean(e.message?.startsWith("Brak wymaganych uprawnień"))
    );
}
