import { describe, it, expect } from "vitest";
import { noShowTone, usageTone } from "@/lib/ui/status-tones";

describe("Kolory liczników ostrzeżeń i wykorzystania (noShowTone / usageTone)", () => {
    it("0 → success, poniżej limitu → warning, limit → danger", () => {
        expect(noShowTone(0, 3)).toBe("success");
        expect(noShowTone(2, 3)).toBe("warning");
        expect(noShowTone(3, 3)).toBe("danger");
        expect(noShowTone(5, 3)).toBe("danger");
    });
    it("usageTone ostrzega dopiero na limicie", () => {
        expect(usageTone(1, 2)).toBe("neutral");
        expect(usageTone(2, 2)).toBe("warning");
        expect(usageTone(0, 0)).toBe("neutral");
    });
});
