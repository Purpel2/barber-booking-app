import { requirePagePermission } from "@/lib/auth/permissions";
import { getDiscountCodesAction } from "./actions";
import DiscountCodesClient from "./DiscountCodesClient";

export const metadata = {
    title: "Kody rabatowe",
    description: "Kody rabatowe do rezerwacji online: ogólne z limitem użyć i dedykowane klientom.",
};

/** zarządzanie kodami rabatowymi (/admin/discount-codes). */
export default async function DiscountCodesPage() {
    await requirePagePermission("MANAGE_SERVICES", "/admin/discount-codes");
    const codes = await getDiscountCodesAction();
    return <DiscountCodesClient initialCodes={codes} />;
}
