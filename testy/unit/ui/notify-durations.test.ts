import { describe, it, expect, vi, beforeEach } from "vitest";

const { custom } = vi.hoisted(() => ({
    custom: vi.fn((_render: unknown, opts: { id?: string }) => opts.id ?? "generated-id"),
}));
vi.mock("react-hot-toast", () => ({ default: { custom, dismiss: vi.fn(), remove: vi.fn() } }));

import { notify, NOTIFY_DURATIONS } from "@/lib/ui/notify";

const lastOpts = () => custom.mock.calls.at(-1)![1] as { id?: string; duration?: number };

describe("Powiadomienia toast: czasy wyświetlania i scalanie", () => {
    beforeEach(() => vi.clearAllMocks());

    it("domyślne czasy: sukces 3 s, info 4 s, ostrzeżenie 5 s, błąd 6 s", () => {
        notify.success("a");
        expect(lastOpts().duration).toBe(3000);
        notify.info("b");
        expect(lastOpts().duration).toBe(4000);
        notify.warning("c");
        expect(lastOpts().duration).toBe(5000);
        notify.error("d");
        expect(lastOpts().duration).toBe(6000);
        expect(NOTIFY_DURATIONS.undo).toBe(6000);
    });

    it("identyczne komunikaty scalane po id; własny id i czas mają pierwszeństwo", () => {
        notify.success("Zapisano");
        expect(lastOpts().id).toBe("Zapisano");
        notify.success("Zapisano", { id: "x", duration: 1000 });
        expect(lastOpts()).toMatchObject({ id: "x", duration: 1000 });
    });

    it("promise: sukces zastępuje toast ładowania (ten sam id, czas sukcesu)", async () => {
        await notify.promise(Promise.resolve(1), { loading: "L", success: "OK", error: "ERR" });
        expect(custom).toHaveBeenCalledTimes(2);
        expect(lastOpts()).toMatchObject({ id: "L", duration: 3000 });
    });

    it("promise: wyjątek zamienia toast w błąd i propaguje wyjątek", async () => {
        await expect(notify.promise(Promise.reject(new Error("boom")), { loading: "L2", success: "OK", error: "ERR" })).rejects.toThrow("boom");
        expect(lastOpts()).toMatchObject({ id: "L2", duration: 6000 });
    });
});
