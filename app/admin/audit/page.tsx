import { Metadata } from "next";
import { requirePagePermission } from "@/lib/auth/permissions";
import { getAdminAuditLogs, getAuditActorsAction } from "./actions";
import { AuditLogClient } from "./AuditLogClient";

export const metadata: Metadata = {
    title: "Dziennik zdarzeń",
    description: "Kto, co i kiedy zmienił w panelu salonu.",
};

/** /admin/audit — dziennik zdarzeń z filtrami operatora, typu zdarzenia, obiektu i dat. */
export default async function AdminAuditPage() {
    await requirePagePermission("MANAGE_SETTINGS", "/admin/audit");
    const [{ logs, totalCount }, actors] = await Promise.all([getAdminAuditLogs({ limit: 100 }), getAuditActorsAction()]);
    return <AuditLogClient initialLogs={logs} totalCount={totalCount} actors={actors} />;
}
