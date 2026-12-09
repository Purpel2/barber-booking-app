"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { revalidatePath } from "next/cache";
import { getSalonRules, saveSalonRules, type SalonRulesConfig } from "@/lib/salon-rules";
import { getSalonOpeningHoursForEditor, normalizeOpeningHours, validateOpeningHours, type OpeningHour } from "@/lib/settings/opening-hours";

export interface SalonSettingsData {
    id: string;
    companyName: string;
    nip?: string | null;
    regon?: string | null;
    addressStreet: string;
    addressCity: string;
    addressPostalCode: string;
    phoneContact: string;
    emailContact: string;
    logoUrl?: string | null;
    mapUrl?: string | null;

    bookingHorizonDays: number;
    minBookingHoursAhead: number;
    minCancelHours: number;
    openingHours: OpeningHour[];
    defaultBreakStart: string;
    defaultBreakEnd: string;

    allowOnSitePayment: boolean;
    allowOnlinePayment: boolean;
    enforceOnlineOnStrikes: boolean;
    maxNoShowStrikes: number;
    noShowExpirationDays: number;
    autoUnblockOnClear: boolean;
    vipDiscountEnabled: boolean;
    noShowFeeAmount: number;
    lateCancelFeeAmount: number;

    termsPdfUrl: string | null;
    termsPdfUpdatedAt: string | null;
    privacyPdfUrl: string | null;
    privacyPdfUpdatedAt: string | null;

    moduleVipClubEnabled: boolean;
    onlineBookingEnabled: boolean;
    demoLoginEnabled: boolean;
    updatedAt: string;
}

const DEFAULT_SETTINGS = {
    id: "default",
    companyName: "Fresh Cut Barbershop",
    nip: "5252819283",
    regon: "389271829",
    addressStreet: "aleja Grunwaldzka 238A",
    addressCity: "Gdańsk",
    addressPostalCode: "80-266",
    phoneContact: "+48 22 123 45 67",
    emailContact: "kontakt@freshcut.pl",
    logoUrl: null,
    mapUrl: "https://maps.google.com",

    bookingHorizonDays: 30,
    minBookingHoursAhead: 1,
    minCancelHours: 1,
    defaultBreakStart: "12:00",
    defaultBreakEnd: "12:30",

    allowOnSitePayment: true,
    allowOnlinePayment: true,
    enforceOnlineOnStrikes: true,
    maxNoShowStrikes: 3,
    noShowExpirationDays: 60,
    autoUnblockOnClear: true,
    vipDiscountEnabled: true,

    termsPdfUrl: null,
    termsPdfUpdatedAt: null,
    privacyPdfUrl: null,
    privacyPdfUpdatedAt: null,

    moduleVipClubEnabled: true,
    onlineBookingEnabled: true,
    demoLoginEnabled: false,
};

type SettingsRow = Awaited<ReturnType<typeof prisma.salonSettings.findUnique>>;

/**
 * Wiersz z bazy → dane dla klienta: Decimal → number i daty → ISO (nie są serializowalne do komponentu klienta).
 * Pomija dawne pola tekstowe regulaminu, polityki prywatności i polityki odwołań (dokumenty są teraz plikami PDF).
 */
function toSettingsData(row: NonNullable<SettingsRow>, openingHours: OpeningHour[]): SalonSettingsData {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { noShowFeeAmount, lateCancelFeeAmount, updatedAt, termsPdfUpdatedAt, privacyPdfUpdatedAt, termsOfService, privacyPolicy, cancellationPolicy, ...rest } = row;
    return {
        ...rest,
        termsPdfUpdatedAt: termsPdfUpdatedAt?.toISOString() ?? null,
        privacyPdfUpdatedAt: privacyPdfUpdatedAt?.toISOString() ?? null,
        noShowFeeAmount: Number(noShowFeeAmount),
        lateCancelFeeAmount: Number(lateCancelFeeAmount),
        openingHours,
        updatedAt: updatedAt.toISOString(),
    };
}

/**
 * Pobiera ustawienia salonu (wymaga MANAGE_SETTINGS: zawiera NIP, opłaty i dokumenty prawne).
 * Jeśli rekord nie istnieje, tworzy domyślny. Dane publiczne udostępnia `getPublicSalonProfile()` (lib/settings/public-settings.ts).
 */
export async function getSalonSettings(): Promise<SalonSettingsData> {
    await assertPermission("MANAGE_SETTINGS");
    try {
        let settings = await prisma.salonSettings.findUnique({
            where: { id: "default" },
        });

        if (!settings) {
            settings = await prisma.salonSettings.create({
                data: DEFAULT_SETTINGS,
            });
        }

        return toSettingsData(settings, await getSalonOpeningHoursForEditor());
    } catch (error) {
        console.error("Błąd podczas pobierania ustawień salonu:", error);
        return {
            ...DEFAULT_SETTINGS,
            noShowFeeAmount: 0,
            lateCancelFeeAmount: 0,
            openingHours: await getSalonOpeningHoursForEditor(),
            updatedAt: new Date().toISOString(),
        };
    }
}

/**
 * Aktualizuje globalne ustawienia biznesowe salonu (wymaga MANAGE_SETTINGS). Dokumenty PDF zapisuje osobno `legal-actions.ts`.
 */
export async function updateSalonSettings(payload: Partial<Omit<SalonSettingsData, "id" | "updatedAt" | "openingHours" | "termsPdfUrl" | "termsPdfUpdatedAt" | "privacyPdfUrl" | "privacyPdfUpdatedAt">>) {
    try {
        const admin = await assertPermission("MANAGE_SETTINGS");
        for (const key of ["noShowFeeAmount", "lateCancelFeeAmount"] as const) {
            const v = payload[key];
            if (v !== undefined && (!Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > 1000)) {
                return { error: "Opłaty muszą mieścić się w zakresie 0–1000 zł." };
            }
        }

        const updated = await prisma.salonSettings.upsert({
            where: { id: "default" },
            update: {
                ...(payload.companyName ? { companyName: payload.companyName.trim() } : {}),
                ...(payload.nip !== undefined ? { nip: payload.nip ? payload.nip.trim() : null } : {}),
                ...(payload.regon !== undefined ? { regon: payload.regon ? payload.regon.trim() : null } : {}),
                ...(payload.addressStreet ? { addressStreet: payload.addressStreet.trim() } : {}),
                ...(payload.addressCity ? { addressCity: payload.addressCity.trim() } : {}),
                ...(payload.addressPostalCode ? { addressPostalCode: payload.addressPostalCode.trim() } : {}),
                ...(payload.phoneContact ? { phoneContact: payload.phoneContact.trim() } : {}),
                ...(payload.emailContact ? { emailContact: payload.emailContact.trim() } : {}),
                ...(payload.logoUrl !== undefined ? { logoUrl: payload.logoUrl ? payload.logoUrl.trim() : null } : {}),
                ...(payload.mapUrl !== undefined ? { mapUrl: payload.mapUrl ? payload.mapUrl.trim() : null } : {}),

                ...(payload.bookingHorizonDays !== undefined ? { bookingHorizonDays: Number(payload.bookingHorizonDays) } : {}),
                ...(payload.minBookingHoursAhead !== undefined ? { minBookingHoursAhead: Number(payload.minBookingHoursAhead) } : {}),
                ...(payload.minCancelHours !== undefined ? { minCancelHours: Number(payload.minCancelHours) } : {}),
                ...(payload.defaultBreakStart ? { defaultBreakStart: payload.defaultBreakStart.trim() } : {}),
                ...(payload.defaultBreakEnd ? { defaultBreakEnd: payload.defaultBreakEnd.trim() } : {}),

                ...(payload.allowOnSitePayment !== undefined ? { allowOnSitePayment: Boolean(payload.allowOnSitePayment) } : {}),
                ...(payload.allowOnlinePayment !== undefined ? { allowOnlinePayment: Boolean(payload.allowOnlinePayment) } : {}),
                ...(payload.enforceOnlineOnStrikes !== undefined ? { enforceOnlineOnStrikes: Boolean(payload.enforceOnlineOnStrikes) } : {}),
                ...(payload.maxNoShowStrikes !== undefined ? { maxNoShowStrikes: Number(payload.maxNoShowStrikes) } : {}),
                ...(payload.noShowExpirationDays !== undefined ? { noShowExpirationDays: Number(payload.noShowExpirationDays) } : {}),
                ...(payload.autoUnblockOnClear !== undefined ? { autoUnblockOnClear: Boolean(payload.autoUnblockOnClear) } : {}),
                ...(payload.vipDiscountEnabled !== undefined ? { vipDiscountEnabled: Boolean(payload.vipDiscountEnabled) } : {}),
                ...(payload.noShowFeeAmount !== undefined ? { noShowFeeAmount: Number(payload.noShowFeeAmount) } : {}),
                ...(payload.lateCancelFeeAmount !== undefined ? { lateCancelFeeAmount: Number(payload.lateCancelFeeAmount) } : {}),

                ...(payload.moduleVipClubEnabled !== undefined ? { moduleVipClubEnabled: Boolean(payload.moduleVipClubEnabled) } : {}),
                ...(payload.onlineBookingEnabled !== undefined ? { onlineBookingEnabled: Boolean(payload.onlineBookingEnabled) } : {}),
                ...(payload.demoLoginEnabled !== undefined ? { demoLoginEnabled: Boolean(payload.demoLoginEnabled) } : {}),
            },
            create: {
                ...DEFAULT_SETTINGS,
                ...payload,
            },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "SALON_SETTINGS_UPDATED",
            entity: "SalonSettings",
            entityId: "default",
            newValues: payload,
        });

        revalidatePath("/admin/settings");
        revalidatePath("/reservations");
        revalidatePath("/profile/appointments");
        revalidatePath("/contact");

        return { success: true, settings: toSettingsData(updated, await getSalonOpeningHoursForEditor()) };
    } catch (error) {
        console.error("Błąd zapisu ustawień salonu:", error);
        return { error: error instanceof Error ? error.message : "Wystąpił błąd podczas zapisywania ustawień salonu." };
    }
}

/** Zapis godzin otwarcia per dzień tygodnia (granica kalendarza, grafików i rezerwacji online). */
export async function updateOpeningHoursAction(rows: OpeningHour[]) {
    const admin = await assertPermission("MANAGE_SETTINGS");
    const clean = normalizeOpeningHours(
        rows
            .map((r) => ({
                dayOfWeek: Number(r.dayOfWeek),
                isOpen: Boolean(r.isOpen),
                openMinute: Math.round(Number(r.openMinute)),
                closeMinute: Math.round(Number(r.closeMinute)),
            }))
            .filter((r) => Number.isInteger(r.dayOfWeek) && r.dayOfWeek >= 1 && r.dayOfWeek <= 7)
    );
    if (rows.length === 0) return { error: "Brak godzin otwarcia do zapisania." };
    const invalid = validateOpeningHours(clean);
    if (invalid) return { error: invalid };
    const before = await getSalonOpeningHoursForEditor();
    await prisma.$transaction(
        clean.map((r) => prisma.salonOpeningHour.upsert({ where: { dayOfWeek: r.dayOfWeek }, update: r, create: r }))
    );
    await recordAuditLog({ userId: admin.id, action: "OPENING_HOURS_UPDATED", entity: "SalonSettings", entityId: "default", oldValues: { openingHours: before }, newValues: { openingHours: clean } });
    revalidatePath("/admin/settings");
    revalidatePath("/admin/calendar");
    revalidatePath("/reservations");
    revalidatePath("/contact");
    return { success: true };
}

/**
 * Pobiera reguły blokad okien czasowych oraz dni wolnych salonu.
 */
export async function getSalonRulesConfig(): Promise<SalonRulesConfig> {
    await assertPermission("MANAGE_SETTINGS");
    return getSalonRules();
}

/**
 * Zapisuje reguły blokad okien czasowych oraz dni wolnych salonu.
 */
export async function updateSalonRulesConfig(config: SalonRulesConfig) {
    await assertPermission("MANAGE_SETTINGS");

    const ok = await saveSalonRules(config);
    if (!ok) {
        return { error: "Błąd podczas zapisywania reguł blokad i dni wolnych salonu." };
    }

    revalidatePath("/admin/settings");
    revalidatePath("/reservations");
    return { success: true };
}
