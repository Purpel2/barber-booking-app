import { describe, it, expect } from "vitest";
import { resolveLedgerRange } from "@/lib/finance/ledger-range";
import { toWarsawDayKey } from "@/lib/db/locks";

const d = (iso: string) => new Date(iso);

describe("Zakresy dat w strefie Europe/Warsaw", () => {
    it("23:30 czasu warszawskiego to wciąż ten sam dzień (UTC byłby już następny)", () => {
        expect(toWarsawDayKey(d("2026-11-21T22:30:00Z"))).toBe("2026-11-21");
        expect(toWarsawDayKey(d("2026-07-21T22:30:00Z"))).toBe("2026-07-22");
    });
    it("presety i zakres własny (odwrócony / >366 dni)", () => {
        expect(resolveLedgerRange({ preset: "today" }, "2026-11-22")).toEqual({ preset: "today", fromKey: "2026-11-22", toKey: "2026-11-22" });
        expect(resolveLedgerRange({ preset: "week" }, "2026-11-22").fromKey).toBe("2026-11-16");
        expect(resolveLedgerRange({}, "2026-11-22").fromKey).toBe("2026-11-01");
        expect(resolveLedgerRange({ preset: "custom", from: "2026-11-10", to: "2026-11-01" }, "2026-11-22")).toMatchObject({ fromKey: "2026-11-01", toKey: "2026-11-10" });
        expect(resolveLedgerRange({ preset: "custom", from: "2020-01-01", to: "2026-11-22" }, "2026-11-22").fromKey).toBe("2025-11-22");
    });
});
