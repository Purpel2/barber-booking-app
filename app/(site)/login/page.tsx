import LoginClient from "./LoginClient";
import { getDemoLoginAccounts } from "@/lib/auth/demo-accounts";

export const dynamic = "force-dynamic";

/** Strona logowania: przekazuje do formularza konta testowe, gdy są włączone w ustawieniach salonu. */
export default async function LoginPage() {
    const demoAccounts = await getDemoLoginAccounts();
    return <LoginClient demoAccounts={demoAccounts} />;
}
