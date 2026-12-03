import { addDaysToDayKey, monthStartDayKey, weekStartDayKey } from "@/lib/admin/warsaw-range";

export type LedgerPreset = "today" | "yesterday" | "week" | "month" | "last30" | "custom";

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Zakres dat rejestru transakcji z presetu (dziś, wczoraj, tydzień, miesiąc, 30 dni) albo z dat podanych ręcznie. */
export function resolveLedgerRange(input: { preset?: string | null; from?: string | null; to?: string | null }, todayKey: string): {
    preset: LedgerPreset;
    fromKey: string;
    toKey: string;
} {
    const preset = (["today", "yesterday", "week", "month", "last30", "custom"].includes(input.preset ?? "") ? input.preset : "month") as LedgerPreset;
    switch (preset) {
        case "today":
            return { preset, fromKey: todayKey, toKey: todayKey };
        case "yesterday": {
            const y = addDaysToDayKey(todayKey, -1);
            return { preset, fromKey: y, toKey: y };
        }
        case "week":
            return { preset, fromKey: weekStartDayKey(todayKey), toKey: todayKey };
        case "last30":
            return { preset, fromKey: addDaysToDayKey(todayKey, -29), toKey: todayKey };
        case "custom": {
            const from = input.from && DAY_KEY.test(input.from) ? input.from : monthStartDayKey(todayKey);
            const to = input.to && DAY_KEY.test(input.to) ? input.to : todayKey;
            const [a, b] = from <= to ? [from, to] : [to, from];
            const capped = addDaysToDayKey(b, -365) > a ? addDaysToDayKey(b, -365) : a;
            return { preset, fromKey: capped, toKey: b };
        }
        case "month":
        default:
            return { preset: "month", fromKey: monthStartDayKey(todayKey), toKey: todayKey };
    }
}
