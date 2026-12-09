import { getStaffRoles, getTeamAccessAction } from "../actions";
import RolesClient from "./RolesClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Role i Uprawnienia",
    description: "Role zespołu, macierz uprawnień i dostęp poszczególnych osób.",
};

/**
 * /admin/staff/roles – role, macierz uprawnień, efektywny dostęp osób. Zaproszenia: /admin/staff.
 */
export default async function AdminRolesPage() {
    await requirePagePermission("MANAGE_STAFF", "/admin/staff/roles");
    const [roles, team] = await Promise.all([getStaffRoles(), getTeamAccessAction()]);
    return <RolesClient initialRoles={roles} team={team} />;
}
