import { prisma } from "@/lib/prisma";

export interface AutomatedReminderRules {
    reminderHoursBefore: number;
    followUpHoursAfter: number;
    vipExpiryDaysBefore: number;
    sendEmailConfirmations: boolean;
    sendInAppAlerts: boolean;
}

export const DEFAULT_REMINDER_RULES: AutomatedReminderRules = {
    reminderHoursBefore: 2,
    followUpHoursAfter: 2,
    vipExpiryDaysBefore: 3,
    sendEmailConfirmations: true,
    sendInAppAlerts: true,
};

const SINGLETON_ID = "default";

/**
 * Reguły przypomnień z tabeli ReminderRuleSet. Funkcja serwerowa bez kontroli uprawnień, używana przez cron;
 * panel korzysta z akcji `getNotificationRules` (MANAGE_COMMUNICATIONS).
 */
export async function loadReminderRules(): Promise<AutomatedReminderRules> {
    try {
        const row = await prisma.reminderRuleSet.findUnique({ where: { id: SINGLETON_ID } });
        if (!row) return DEFAULT_REMINDER_RULES;
        return {
            reminderHoursBefore: row.reminderHoursBefore,
            followUpHoursAfter: row.followUpHoursAfter,
            vipExpiryDaysBefore: row.vipExpiryDaysBefore,
            sendEmailConfirmations: row.sendEmailConfirmations,
            sendInAppAlerts: row.sendInAppAlerts,
        };
    } catch (err) {
        console.error("[reminder-rules] Odczyt ReminderRuleSet nieudany – używam wartości domyślnych:", err);
        return DEFAULT_REMINDER_RULES;
    }
}

/** Walidacja zakresów – zwraca komunikat błędu albo null. */
export function validateReminderRules(r: AutomatedReminderRules): string | null {
    const ints: [keyof AutomatedReminderRules, number, number][] = [
        ["reminderHoursBefore", 1, 168],
        ["followUpHoursAfter", 1, 168],
        ["vipExpiryDaysBefore", 1, 30],
    ];
    for (const [key, min, max] of ints) {
        const v = Number(r[key]);
        if (!Number.isInteger(v) || v < min || v > max) return `Wartość „${key}” musi być liczbą całkowitą ${min}–${max}.`;
    }
    return null;
}

/** Zapisuje reguły przypomnień w tabeli ReminderRuleSet i zwraca zapisane wartości. */
export async function saveReminderRules(r: AutomatedReminderRules): Promise<AutomatedReminderRules> {
    const data = {
        reminderHoursBefore: Number(r.reminderHoursBefore),
        followUpHoursAfter: Number(r.followUpHoursAfter),
        vipExpiryDaysBefore: Number(r.vipExpiryDaysBefore),
        sendEmailConfirmations: Boolean(r.sendEmailConfirmations),
        sendInAppAlerts: Boolean(r.sendInAppAlerts),
    };
    await prisma.reminderRuleSet.upsert({ where: { id: SINGLETON_ID }, update: data, create: { id: SINGLETON_ID, ...data } });
    return data;
}
