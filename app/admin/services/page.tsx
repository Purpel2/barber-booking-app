import { getAdminServices } from "./actions";
import ServicesClient from "./ServicesClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Katalog Usług",
    description: "Zarządzanie ofertą usług, cenami i kategoriami w salonie.",
};

/** Strona usług w panelu. Kategorie usług to stały enum (HAIR / BEARD / COMBO / CARE). */
export default async function AdminServicesPage() {
    await requirePagePermission("MANAGE_SERVICES", "/admin/services");
    const services = await getAdminServices();
    return <ServicesClient initialServices={services} />;
}
