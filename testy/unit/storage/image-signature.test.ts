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

import { sniffImageMime, checkImageUpload } from "@/lib/storage/image-signature";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Walidacja wgrywanego obrazu po treści pliku", () => {
    const pad = (head: number[]) => new Uint8Array([...head, ...new Array(16).fill(0)]);
    const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0));
    it("rozpoznaje JPG, PNG, WebP, AVIF", () => {
        expect(sniffImageMime(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
        expect(sniffImageMime(pad([0x89, ...ascii("PNG"), 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
        expect(sniffImageMime(pad([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]))).toBe("image/webp");
        expect(sniffImageMime(pad([0, 0, 0, 0x1c, ...ascii("ftypavif")]))).toBe("image/avif");
    });
    it("odrzuca plik udający obraz, pusty i za duży", () => {
        expect(checkImageUpload(pad(ascii("<svg onload=alert(1)>")), 1024)).toEqual({ ok: false, error: "Plik nie jest obrazem JPG, PNG, WebP ani AVIF." });
        expect(checkImageUpload(new Uint8Array(), 1024).ok).toBe(false);
        expect(checkImageUpload(pad([0xff, 0xd8, 0xff]), 4).ok).toBe(false);
        expect(checkImageUpload(pad([0xff, 0xd8, 0xff]), 1024)).toEqual({ ok: true, mime: "image/jpeg" });
    });
});
