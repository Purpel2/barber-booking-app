import { prisma } from "@/lib/prisma";

export type FeatureFlag = "vipClub" | "onlineBooking";

const FEATURE_COLUMNS: Record<FeatureFlag, "moduleVipClubEnabled" | "onlineBookingEnabled"> = {
    vipClub: "moduleVipClubEnabled",
    onlineBooking: "onlineBookingEnabled",
};

/**
 * Sprawdza, czy dany moduł biznesowy jest aktywny w konfiguracji SalonSettings.
 */
export async function isFeatureEnabled(feature: FeatureFlag): Promise<boolean> {
    try {
        const col = FEATURE_COLUMNS[feature];
        const settings = await prisma.salonSettings.findUnique({
            where: { id: "default" },
            select: { [col]: true },
        });

        if (!settings) return true;
        return Boolean((settings as Record<string, unknown>)[col] ?? true);
    } catch {
        return true;
    }
}

/**
 * Blokuje operację i rzuca błąd, jeśli moduł biznesowy został wyłączony przez właściciela salonu.
 */
export async function assertFeatureEnabled(feature: FeatureFlag): Promise<void> {
    const enabled = await isFeatureEnabled(feature);
    if (!enabled) {
        throw new Error(`Moduł '${feature}' został wyłączony w konfiguracji salonu.`);
    }
}
