/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { findUnique: vi.fn(), findMany: vi.fn() },
        notification: { create: vi.fn() },
        contactInquiry: { findMany: vi.fn() },
        reservation: { findMany: vi.fn() },
    };
    return { db, sendEmail: vi.fn(), schedule: vi.fn(), blocked: vi.fn(), actor: { id: "u_admin", role: "ADMIN", customPermissions: [] as string[] } };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/marketing/campaign-queue", () => ({ cancelScheduledCampaign: vi.fn(), enqueueCampaign: vi.fn(), processCampaignQueue: vi.fn() }));
vi.mock("@/lib/marketing/audiences", () => ({ canReceive: vi.fn(), loadAudience: vi.fn() }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/staff/schedules", async (orig) => ({ ...(await orig<any>()), getBarberDailySchedule: h.schedule }));
vi.mock("@/lib/calendar/blocked-slots", async (orig) => ({ ...(await orig<any>()), getBlockedRangesForTarget: h.blocked }));

import { COLOR_PRESETS, isPresetColor } from "@/lib/ui/color-presets";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Paleta kolorów ról", () => {
    const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lum = (h: string) => {
        const [r, g, b] = rgb(h).map(lin);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const lab = (h: string) => {
        const [r, g, b] = rgb(h).map(lin);
        const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
        const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
        return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
    };
    const CARD = "#1c1b1b";

    it("12 kolorów, unikalne, wszystkie rozpoznawane jako preset", () => {
        expect(COLOR_PRESETS).toHaveLength(12);
        expect(new Set(COLOR_PRESETS.map((p) => p.hex)).size).toBe(12);
        expect(COLOR_PRESETS.every((p) => isPresetColor(p.hex.toUpperCase()))).toBe(true);
    });
    it("kontrast kropki do tła karty ≥ 3:1 (WCAG 1.4.11)", () => {
        for (const p of COLOR_PRESETS) expect((lum(p.hex) + 0.05) / (lum(CARD) + 0.05), p.name).toBeGreaterThanOrEqual(3);
    });
    it("każda para rozróżnialna (ΔE76 ≥ 12)", () => {
        for (let i = 0; i < COLOR_PRESETS.length; i++)
            for (let j = i + 1; j < COLOR_PRESETS.length; j++) {
                const a = lab(COLOR_PRESETS[i].hex), b = lab(COLOR_PRESETS[j].hex);
                expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${COLOR_PRESETS[i].name} / ${COLOR_PRESETS[j].name}`).toBeGreaterThanOrEqual(12);
            }
    });
});
