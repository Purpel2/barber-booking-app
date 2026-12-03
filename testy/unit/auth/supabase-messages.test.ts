import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { supabaseAuthMessage } from "@/lib/auth/supabase-errors";

describe("Komunikaty Supabase Auth po polsku", () => {
    it("znane błędy tłumaczone, nieznane → komunikat ogólny (bez angielskiego)", () => {
        expect(supabaseAuthMessage("Invalid login credentials")).toBe("Błędny adres e-mail lub hasło.");
        expect(supabaseAuthMessage("User already registered")).toMatch(/już zarejestrowany/);
        expect(supabaseAuthMessage("Email rate limit exceeded")).toMatch(/Za dużo prób/);
        expect(supabaseAuthMessage("Some internal GoTrue failure", "Ogólny")).toBe("Ogólny");
    });
});
