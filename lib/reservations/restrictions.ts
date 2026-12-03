import { prisma } from "@/lib/prisma";

export interface RestrictionCheckResult {
    isRestricted: boolean;
    reason?: string | null;
}

/**
 * Sprawdza, czy klient posiada aktywną regułę zakazu obsługi u danego fryzjera (ClientBarberRestriction).
 */
export async function checkClientBarberRestriction(
    userId: string | null | undefined,
    barberId: string | null | undefined
): Promise<RestrictionCheckResult> {
    if (!userId || !barberId) {
        return { isRestricted: false };
    }

    try {
        if (!prisma.clientBarberRestriction?.findUnique) {
            return { isRestricted: false };
        }

        const restriction = await prisma.clientBarberRestriction.findUnique({
            where: {
                userId_barberId: {
                    userId,
                    barberId,
                },
            },
            select: {
                reason: true,
            },
        });

        if (restriction) {
            return {
                isRestricted: true,
                reason: restriction.reason || "Wybrany fryzjer nie realizuje usług dla tego klienta na mocy reguły wykluczenia.",
            };
        }
    } catch (error) {
        console.error("Błąd podczas sprawdzania ClientBarberRestriction:", error);
    }

    return { isRestricted: false };
}
