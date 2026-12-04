import "server-only";
import { prisma } from "@/lib/prisma";

export interface DemoAccount {
    label: string;
    email: string;
    password: string;
}

const DEMO_ACCOUNTS: { label: string; email: string }[] = [
    { label: "Admin", email: "admin@freshcut.pl" },
    { label: "Barber", email: "barber@freshcut.pl" },
    { label: "Klient", email: "klient@freshcut.pl" },
];

/**
 * Konta testowe do szybkiego logowania: zwraca listę tylko wtedy, gdy przełącznik w ustawieniach salonu jest włączony
 * i ustawiono zmienną DEMO_ACCOUNTS_PASSWORD; w przeciwnym razie pustą listę.
 */
export async function getDemoLoginAccounts(): Promise<DemoAccount[]> {
    const password = process.env.DEMO_ACCOUNTS_PASSWORD?.trim();
    if (!password) return [];
    const settings = await prisma.salonSettings
        .findUnique({ where: { id: "default" }, select: { demoLoginEnabled: true } })
        .catch(() => null);
    if (!settings?.demoLoginEnabled) return [];
    return DEMO_ACCOUNTS.map((a) => ({ ...a, password }));
}
