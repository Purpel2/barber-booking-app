import { getCommunicationsData } from "./actions";
import { getInboxAction } from "./inbox-actions";
import CommunicationsClient from "./CommunicationsClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Komunikacja",
    description: "Wiadomości od klientów, kampanie i automatyczne przypomnienia.",
};

/** /admin/communications – jedyna skrzynka wiadomości kontaktowych + kampanie. */
export default async function CommunicationsPage() {
    await requirePagePermission("MANAGE_COMMUNICATIONS", "/admin/communications");
    const [data, inbox] = await Promise.all([getCommunicationsData(), getInboxAction()]);
    return <CommunicationsClient initialData={data} inbox={inbox} />;
}
