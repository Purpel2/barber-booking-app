export type AudiencePreset = "ALL_CONSENTED" | "VIP" | "WINBACK_30" | "INACTIVE_90" | "BY_BARBER";
export type BroadcastChannel = "IN_APP" | "EMAIL";

export const AUDIENCE_PRESETS: { id: AudiencePreset; label: string; description: string }[] = [
    { id: "ALL_CONSENTED", label: "Wszyscy klienci", description: "Każdy klient z aktywną zgodą na wybrany kanał." },
    { id: "VIP", label: "Klub VIP", description: "Aktywna subskrypcja." },
    { id: "WINBACK_30", label: "Klienci do powrotu", description: "Ostatnia wizyta 30–90 dni temu, brak kolejnej rezerwacji." },
    { id: "INACTIVE_90", label: "Klienci nieaktywni", description: "Ostatnia wizyta ponad 90 dni temu, brak rezerwacji." },
    { id: "BY_BARBER", label: "Wg barbera", description: "Ostatnia wizyta u wybranego barbera." },
];

export interface AudienceMember {
    userId: string;
    fullName: string;
    email: string | null;
    emailConsent: boolean;
    optedOut: boolean;
}

export interface AudienceUserInput {
    id: string;
    fullName: string;
    email: string | null;
    marketingEmailConsent: boolean;
    marketingOptOutAt: Date | null;
    hasActiveSubscription: boolean;
    lastVisit: { at: Date; barberId: string } | null;
    hasUpcoming: boolean;
}

const DAY = 86_400_000;

/** Czy klient należy do grupy (czysta funkcja — testowalna). */
export function matchesPreset(u: AudienceUserInput, preset: AudiencePreset, now: Date, barberId?: string): boolean {
    const daysSince = u.lastVisit ? (now.getTime() - u.lastVisit.at.getTime()) / DAY : null;
    switch (preset) {
        case "VIP":
            return u.hasActiveSubscription;
        case "WINBACK_30":
            return !u.hasUpcoming && daysSince !== null && daysSince >= 30 && daysSince < 90;
        case "INACTIVE_90":
            return !u.hasUpcoming && daysSince !== null && daysSince >= 90;
        case "BY_BARBER":
            return Boolean(barberId) && u.lastVisit?.barberId === barberId;
        case "ALL_CONSENTED":
        default:
            return true;
    }
}

/** Dostępność kanału dla odbiorcy: zgoda + dane kontaktowe + brak rezygnacji. */
export function canReceive(m: AudienceMember, channel: BroadcastChannel): boolean {
    if (m.optedOut) return false;
    if (channel === "EMAIL") return m.emailConsent && Boolean(m.email);
    return true;
}
