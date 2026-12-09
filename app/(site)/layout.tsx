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
 */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  const now = new Date();

  const [databaseUser, unreadNotificationsCount, hasActiveServicePromo, hasActiveMembershipPromo, vipMembership] = await Promise.all([
    authUser
      ?
        prisma.user.findUnique({
          where: { id: authUser.id },
          select: { id: true, firstName: true, fullName: true, email: true, avatarUrl: true, role: true },
        })
      : Promise.resolve(null),
    authUser
      ? prisma.notification.count({ where: { userId: authUser.id, isRead: false } })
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
      .then((c) => c > 0),
    hasVisibleMembershipPromo(now).catch(() => false),
    authUser ? getCurrentVipMembership(authUser.id, now).catch(() => null) : Promise.resolve(null),
  ]);

  return (
    <div className="min-h-dvh flex flex-col w-full">
      <NavBar
        user={databaseUser}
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
