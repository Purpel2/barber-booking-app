import { getSalonSettings, getSalonRulesConfig } from "./actions";
import SettingsClient from "./SettingsClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Ustawienia Salonu",
    description: "Konfiguracja globalnych parametrów salonu, płatności, polityki odwołań i horyzontu rezerwacji.",
};

/**
 * Podstrona konfiguracji salonu w panelu administratora (/admin/settings).
 */
export default async function AdminSettingsPage() {
    await requirePagePermission("MANAGE_SETTINGS", "/admin/settings");
    const [initialSettings, initialRules] = await Promise.all([
        getSalonSettings(),
        getSalonRulesConfig(),
    ]);

    return <SettingsClient initialSettings={initialSettings} initialRules={initialRules} />;
}
