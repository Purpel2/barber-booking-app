import { describe, it, expect, beforeEach } from "vitest";
import { acquireScrollLock } from "@/lib/ui/scroll-lock";

describe("Blokada przewijania z licznikiem", () => {
    beforeEach(() => {
        (globalThis as unknown as { document: unknown }).document = { body: { style: { overflow: "" } } };
    });
    it("podwójne zwolnienie tego samego uchwytu nie zdejmuje cudzej blokady", () => {
        const body = (globalThis as unknown as { document: { body: { style: { overflow: string } } } }).document.body;
        const a = acquireScrollLock();
        const b = acquireScrollLock();
        a();
        a();
        expect(body.style.overflow).toBe("hidden");
        b();
        expect(body.style.overflow).toBe("");
    });
});
