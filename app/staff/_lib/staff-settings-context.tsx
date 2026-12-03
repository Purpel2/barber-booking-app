"use client";

import { createContext, useContext, type ReactNode } from "react";
import { defaultStaffSettings, type StaffSettings } from "@/lib/staff/settings";

const StaffSettingsContext = createContext<StaffSettings>(defaultStaffSettings());

/** Ustawienia stanowiska konta wczytane w layoucie /staff, dostępne dla trybu stanowiska i maskowania kwot. */
export function StaffSettingsProvider({ value, children }: { value: StaffSettings; children: ReactNode }) {
    return <StaffSettingsContext.Provider value={value}>{children}</StaffSettingsContext.Provider>;
}

/** Ustawienia stanowiska bieżącego konta z kontekstu StaffSettingsProvider. */
export function useStaffSettings(): StaffSettings {
    return useContext(StaffSettingsContext);
}
