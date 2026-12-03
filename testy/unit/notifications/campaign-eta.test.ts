import { describe, it, expect } from "vitest";
import { estimateCampaignEta } from "@/lib/marketing/campaign-eta";

describe("Szacowany czas wysyłki kampanii", () => {
    it("następna partia o najbliższej pełnej 5-minutówce, koniec po kolejnych partiach", () => {
        const eta = estimateCampaignEta(164, new Date("2026-11-25T14:32:10Z"), 50);
        expect(eta?.batches).toBe(4);
        expect(eta?.nextRunAt.toISOString()).toBe("2026-11-25T14:35:00.000Z");
        expect(eta?.finishAt.toISOString()).toBe("2026-11-25T14:50:00.000Z");
        expect(estimateCampaignEta(0, new Date())).toBeNull();
    });
});
