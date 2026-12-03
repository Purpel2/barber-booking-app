import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: ".env.e2e.local" });
dotenv.config({ path: ".env.local" });
dotenv.config();

export type E2ERole = "admin" | "barber" | "client";

export interface RoleCredentials {
    email: string;
    password: string;
}

const read = (key: string) => process.env[key]?.trim() || undefined;

export const CREDENTIALS: Record<E2ERole, RoleCredentials | null> = {
    admin: pair("E2E_ADMIN_EMAIL", "E2E_ADMIN_PASSWORD"),
    barber: pair("E2E_BARBER_EMAIL", "E2E_BARBER_PASSWORD"),
    client: pair("E2E_CLIENT_EMAIL", "E2E_CLIENT_PASSWORD"),
};

function pair(emailKey: string, passwordKey: string): RoleCredentials | null {
    const email = read(emailKey);
    const password = read(passwordKey);
    return email && password ? { email, password } : null;
}

export const ALLOW_MUTATIONS = read("E2E_ALLOW_MUTATIONS") === "1";

export const AUTH_DIR = path.join(__dirname, "..", ".auth");
export const storageStateFor = (role: E2ERole) => path.join(AUTH_DIR, `${role}.json`);

export const hasRole = (role: E2ERole) => CREDENTIALS[role] !== null;

export const SKIP_NO_ROLE = (role: E2ERole) =>
    `Brak konta testowego „${role}” — ustaw E2E_${role.toUpperCase()}_EMAIL i E2E_${role.toUpperCase()}_PASSWORD.`;

export const SKIP_NO_MUTATIONS = "Scenariusz zapisuje dane — uruchom z E2E_ALLOW_MUTATIONS=1 na bazie deweloperskiej.";
