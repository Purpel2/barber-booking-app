import type { ReactNode } from "react";
import { Permission } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin, hasPermission } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/admin/role-labels";
import { parseStaffSettings } from "@/lib/staff/settings";
import { StaffShell } from "./_components/StaffShell";
import { canPreviewOtherChairs, resolvePreviewBarber } from "@/lib/staff/preview-barber-server";

export const metadata = {
    title: { default: "Stanowisko | Fresh Cut", template: "%s | Stanowisko Fresh Cut" },
    description: "Stanowisko barbera: dzisiejsze wizyty, grafik, portfolio i powiadomienia.",
};

/**
 * Powłoka stanowiska barbera: pasek boczny (md+), dolna nawigacja na telefonie, menu konta i ustawienia stanowiska.
 * Tryb fotela (/staff/chair) renderuje się bez powłoki.
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
    const user = await assertStaffOrAdmin();
    const previewing = !user.barber && canPreviewOtherChairs(user);
    const [unreadCount, settingsRow, preview] = await Promise.all([
        prisma.notification.count({ where: { userId: user.id, isRead: false } }),
        prisma.user.findUnique({ where: { id: user.id }, select: { staffSettings: true } }),
        previewing ? resolvePreviewBarber() : Promise.resolve(null),
    ]);

    return (
        <StaffShell
            user={{
                id: user.id,
                fullName: user.fullName,
                avatarUrl: user.avatarUrl ?? null,
                roleLabel: user.barber ? user.barber.role || "Barber" : roleLabel(user.role),
            }}
            unreadCount={unreadCount}
            canOpenAdmin={user.role === "ADMIN" || Object.values(Permission).some((p) => hasPermission(user, p))}
            isBarber={Boolean(user.barber)}
            canUseChairMode={Boolean(user.barber) || user.role === "ADMIN"}
            caption={preview ? `Podgląd: ${preview.name}` : "Mój fotel"}
            settings={parseStaffSettings(settingsRow?.staffSettings)}
        >
            {children}
        </StaffShell>
    );
}
