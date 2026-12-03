import { describe, it, expect, vi } from "vitest";
import { normalizePresetColor, isPresetColor } from "@/lib/ui/color-presets";

vi.mock("@/lib/prisma", () => {
    const tx = {
        promotion: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
        promotionItem: { deleteMany: vi.fn() },
    };
    return {
        prisma: {
            service: { findMany: vi.fn() },
            promotion: { findMany: vi.fn() },
            $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
            __tx: tx,
        },
    };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));

describe("Kolor roli tylko z palety", () => {
    it("normalizuje wartości spoza palety", () => {
        expect(isPresetColor("#3B82F6")).toBe(true);
        expect(normalizePresetColor("#3B82F6")).toBe("#3b82f6");
        expect(normalizePresetColor("#123456")).toBe("#e05252");
        expect(normalizePresetColor(undefined)).toBe("#e05252");
    });
});
