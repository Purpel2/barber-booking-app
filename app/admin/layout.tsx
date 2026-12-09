import { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
import { Permission } from "@prisma/client";
import AdminSidebar from "./_components/AdminSidebar";
import AdminTopBar from "./_components/AdminTopBar";
import AdminBottomNav from "./_components/AdminBottomNav";
import { NavBadgesProvider } from "./_components/NavBadgesProvider";
import { AdminViewerProvider } from "./_components/AdminViewerProvider";
import { CommandPalette } from "@/app/admin/_kit/CommandPalette";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/has-permission";
import type { NavViewer } from "@/lib/admin/nav";

export const metadata = {
    title: { default: "Panel | Fresh Cut Admin", template: "%s | Fresh Cut Admin" },
};

/**
 * Layout strefy panelu (/admin): serwerowa weryfikacja dostępu (pracownik bez żadnego uprawnienia panelu wraca na /staff),
 * pasek boczny (rail na lg, pełny na xl),
 * górny pasek z breadcrumbs, dolna nawigacja mobilna i globalna paleta poleceń.
 * Uprawnienia efektywne (rola + indywidualne) liczone są tu, na serwerze – klient dostaje gotową listę.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
    const adminUser = await assertStaffOrAdmin();
    if (adminUser.role === "STAFF" && !Object.values(Permission).some((p) => hasPermission(adminUser, p))) redirect("/staff");
    const cookieStore = await cookies();

    const viewer: NavViewer = {
        role: adminUser.role,
        permissions: Object.values(Permission).filter((p) => hasPermission(adminUser, p)),
        isBarber: Boolean(adminUser.barber),
    };

    const userData = {
        id: adminUser.id,
        fullName: adminUser.fullName || "Użytkownik panelu",
        email: adminUser.email,
        avatarUrl: adminUser.avatarUrl,
        role: adminUser.role,
    };

    return (
        <AdminViewerProvider permissions={viewer.permissions}>
            <NavBadgesProvider>
                <div className="min-h-dvh bg-background text-on-surface flex w-full relative">
                    <CommandPalette user={adminUser} />

                    <AdminSidebar
                        user={userData}
                        viewer={viewer}
                        initialCollapsed={cookieStore.get("admin_sidebar_collapsed")?.value === "true"}
                    />

                    <div className="flex-1 min-w-0 flex flex-col w-full pb-24 lg:pb-0 print:pb-0">
                        <AdminTopBar user={userData} />
                        <main className="flex-1 min-w-0 w-full py-6 md:py-8 px-4 sm:px-6 lg:px-10 3xl:px-14 4xl:px-16 max-w-680 mx-auto print:p-0 print:max-w-none">
                            {children}
                        </main>
                    </div>

                    <AdminBottomNav viewer={viewer} />
                </div>
            </NavBadgesProvider>
        </AdminViewerProvider>
    );
}
