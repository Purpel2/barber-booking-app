import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { SECTION_LABEL } from "../_lib/ui";
import { StaffNotificationsList } from "./StaffNotificationsList";

export const dynamic = "force-dynamic";
export const metadata = { title: "Powiadomienia" };

/** Powiadomienia pracownika: najnowsze 50, nieprzeczytane wyróżnione. */
export default async function StaffNotificationsPage() {
    const user = await assertStaffOrAdmin();
    const notifications = await prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, title: true, message: true, linkUrl: true, isRead: true, createdAt: true },
    });

    return (
        <main className="max-w-3xl mx-auto px-4 md:px-6 py-6 space-y-5">
            <div>
                <p className={SECTION_LABEL}>Stanowisko</p>
                <h1 className="font-headline text-2xl font-black">Powiadomienia</h1>
            </div>
            <StaffNotificationsList items={notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))} />
        </main>
    );
}
