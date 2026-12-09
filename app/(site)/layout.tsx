import type { ReactNode } from "react";
import NavBar from "@/app/components/NavBar";
import Footer from "@/app/components/footer";
import { SiteFooterGate } from "@/app/components/SiteFooterGate";
import ClientBottomNav, { ClientBottomNavSpacer } from "@/app/components/ClientBottomNav";
import { createClient } from "@/utils/supabase/server";
import { prisma } from "@/lib/prisma";
import { SERVICE_PROMO_TARGETS } from "@/lib/promotions-shared";
import { hasVisibleMembershipPromo } from "@/lib/membership/promotions";
import { blocksNewCheckout, getCurrentVipMembership } from "@/lib/membership/current";

/**
 * Powłoka publicznej witryny salonu: NavBar, treść i stopka.
 * Panele /admin i /staff mają własne layouty i nie wykonują zapytań tej powłoki.
 * Awaria bazy albo logowania nie wyłącza powłoki: pasek i stopka renderują się bez danych konta i promocji.
 */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const authUser = await createClient()
    .then((supabase) => supabase.auth.getUser())
    .then((res) => res.data.user)
    .catch(() => null);

  const now = new Date();

  const [databaseUser, unreadNotificationsCount, hasActiveServicePromo, hasActiveMembershipPromo, vipMembership] = await Promise.all([
    authUser
      ?
        prisma.user.findUnique({
          where: { id: authUser.id },
          select: {
            id: true,
            firstName: true,
            fullName: true,
            email: true,
            avatarUrl: true,
            role: true,
            customPermissions: true,
            staffRole: { select: { permissions: true } },
          },
        }).catch(() => null)
      : Promise.resolve(null),
    authUser
      ? prisma.notification.count({ where: { userId: authUser.id, isRead: false } }).catch(() => 0)
      : Promise.resolve(0),
    prisma.promotion
      .count({
        where: {
          isActive: true,
          targetType: { in: [...SERVICE_PROMO_TARGETS] },
          startDate: { lte: now },
          endDate: { gte: now },
        },
      })
      .then((c) => c > 0)
      .catch(() => false),
    hasVisibleMembershipPromo(now).catch(() => false),
    authUser ? getCurrentVipMembership(authUser.id, now).catch(() => null) : Promise.resolve(null),
  ]);

  return (
    <div className="min-h-dvh flex flex-col w-full">
      <NavBar
        user={
          databaseUser
            ? {
                id: databaseUser.id,
                firstName: databaseUser.firstName,
                fullName: databaseUser.fullName,
                email: databaseUser.email,
                avatarUrl: databaseUser.avatarUrl,
                role: databaseUser.role,
                canOpenAdmin:
                  databaseUser.role === "ADMIN" ||
                  (databaseUser.role === "STAFF" && (databaseUser.customPermissions.length > 0 || (databaseUser.staffRole?.permissions.length ?? 0) > 0)),
              }
            : null
        }
        isVip={Boolean(databaseUser && vipMembership)}
        vipPlanName={databaseUser && vipMembership ? vipMembership.planName : null}
        unreadNotificationsCount={unreadNotificationsCount}
        hasActiveServicePromo={hasActiveServicePromo}
        hasActiveMembershipPromo={hasActiveMembershipPromo && !blocksNewCheckout(vipMembership)}
      />
      <main className="grow">{children}</main>
      <SiteFooterGate>
        <Footer />
      </SiteFooterGate>
      {databaseUser && (
        <>
          <ClientBottomNavSpacer />
          <ClientBottomNav unreadCount={unreadNotificationsCount} />
        </>
      )}
    </div>
  );
}
