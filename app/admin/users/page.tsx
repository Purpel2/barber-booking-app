import { getAdminUsers, getNoShowLimit } from "./actions";
import UsersClient from "./UsersClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Baza Klientów",
    description: "Klienci salonu: retencja, ostrzeżenia No-Show, ponowne umawianie i archiwizacja.",
};

/** /admin/users — wyłącznie konta klientów (personel: /admin/staff). */
export default async function AdminUsersPage() {
    await requirePagePermission("VIEW_CUSTOMERS", "/admin/users");
    const [users, noShowLimit] = await Promise.all([getAdminUsers(), getNoShowLimit()]);
    return <UsersClient initialUsers={users} noShowLimit={noShowLimit} />;
}
