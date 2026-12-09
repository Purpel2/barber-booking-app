import { prisma } from "@/lib/prisma";
import { pluralPl } from "@/lib/format";
import { resolvePlanQuota } from "@/lib/membership/plan-quota";
import { getSubscriptionBenefitBalance } from "@/lib/membership/subscription-benefits";
import { notifyAdmins } from "@/lib/finance/staff-alerts";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { transactionalEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";

const appOrigin = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const warsawDayMonth = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "long" });
const DAY_MS = 86_400_000;

/** Data w strefie salonu, np. „7 stycznia”. */
export function vipDate(d: Date): string {
    return warsawDayMonth.format(d);
}

/**
 * Opis puli pakietu, np. „2 wizyty i 1 odświeżenie”.
 * @param full - Liczba wizyt.
 * @param refresh - Liczba odświeżeń (pomijana przy 0).
 */
export function vipPoolText(full: number, refresh: number): string {
    const parts: string[] = [];
    if (full > 0 || refresh === 0) parts.push(`${full} ${pluralPl(full, "wizyta", "wizyty", "wizyt")}`);
    if (refresh > 0) parts.push(`${refresh} ${pluralPl(refresh, "odświeżenie", "odświeżenia", "odświeżeń")}`);
    return parts.join(" i ");
}

/**
 * Powiadomienie klienta o Klubie VIP w dzwonku, opcjonalnie także e-mailem. Nigdy nie rzuca.
 * @param userId - Klient.
 * @param notice - Tytuł, treść i czy wysłać e-mail.
 */
export async function notifyVipClient(userId: string, notice: { title: string; message: string; email?: boolean }): Promise<void> {
    try {
        await prisma.notification.create({
            data: { userId, title: notice.title, message: notice.message, type: "SUBSCRIPTION", linkUrl: "/profile/billing" },
        });
        if (!notice.email) return;
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
        if (!user?.email) return;
        const salon = await getPublicSalonProfile().catch(() => null);
        await sendEmail({
            to: user.email,
            subject: `Fresh Cut: ${notice.title}`,
            text: `${notice.message}\n\n${appOrigin()}/profile/billing`,
            html: transactionalEmailHtml({
                heading: notice.title,
                intro: notice.message,
                rows: [],
                cta: { label: "Subskrypcje i rozliczenia", url: `${appOrigin()}/profile/billing` },
                salon,
            }),
        });
    } catch (err: unknown) {
        console.error("[VIP] Błąd powiadomienia klienta:", err);
    }
}

/** Powiadomienie administratorów o zdarzeniu w Klubie VIP. Nigdy nie rzuca. */
async function notifyVipAdmins(title: string, message: string): Promise<void> {
    await notifyAdmins(prisma, { title, message, linkUrl: "/admin/membership" }).catch((err: unknown) =>
        console.error("[VIP] Błąd powiadomienia administratorów:", err)
    );
}

async function loadSubscription(where: { id: string } | { stripeSubscriptionId: string }) {
    return prisma.userSubscription.findUnique({
        where: "id" in where ? { id: where.id } : { stripeSubscriptionId: where.stripeSubscriptionId },
        select: {
            id: true,
            userId: true,
            expiresAt: true,
            user: { select: { fullName: true } },
            plan: { select: { name: true, benefitQuotas: true } },
        },
    });
}

/** Powitanie w Klubie VIP po pierwszej aktywacji subskrypcji (klient) i informacja dla administratorów. */
export async function notifyVipWelcome(subscriptionId: string): Promise<void> {
    const sub = await loadSubscription({ id: subscriptionId }).catch(() => null);
    if (!sub) return;
    const q = resolvePlanQuota(sub.plan);
    await notifyVipClient(sub.userId, {
        title: "Witaj w Klubie VIP!",
        message: `Pakiet „${sub.plan.name}” jest aktywny. W każdym okresie masz ${vipPoolText(q.fullServicesCount, q.refreshServicesCount)}. Kolejne odnowienie: ${vipDate(sub.expiresAt)}.`,
        email: true,
    });
    await notifyVipAdmins("Nowa subskrypcja VIP", `${sub.user.fullName}: pakiet „${sub.plan.name}”.`);
}

/** Odnowienie opłacone: nowa pula wizyt. */
export async function notifyVipRenewed(stripeSubscriptionId: string): Promise<void> {
    const sub = await loadSubscription({ stripeSubscriptionId }).catch(() => null);
    if (!sub) return;
    const q = resolvePlanQuota(sub.plan);
    await notifyVipClient(sub.userId, {
        title: "Pakiet VIP odnowiony",
        message: `Pakiet „${sub.plan.name}” odnowiony. Nowa pula: ${vipPoolText(q.fullServicesCount, q.refreshServicesCount)} do ${vipDate(sub.expiresAt)}.`,
    });
}

/** Nieudana płatność za odnowienie: klient (także e-mailem) i administratorzy. */
export async function notifyVipPaymentFailed(stripeSubscriptionId: string): Promise<void> {
    const sub = await loadSubscription({ stripeSubscriptionId }).catch(() => null);
    if (!sub) return;
    await notifyVipClient(sub.userId, {
        title: "Płatność za pakiet VIP nieudana",
        message: `Nie udało się pobrać opłaty za pakiet „${sub.plan.name}”. Zaktualizuj kartę w Subskrypcjach i rozliczeniach – płatność zostanie ponowiona automatycznie.`,
        email: true,
    });
    await notifyVipAdmins("Nieudana płatność VIP", `${sub.user.fullName}: pakiet „${sub.plan.name}”.`);
}

/** Subskrypcja zakończona (wygasła albo anulowana w Stripe). */
export async function notifyVipEnded(stripeSubscriptionId: string): Promise<void> {
    const sub = await loadSubscription({ stripeSubscriptionId }).catch(() => null);
    if (!sub) return;
    await notifyVipClient(sub.userId, {
        title: "Pakiet VIP zakończony",
        message: `Pakiet „${sub.plan.name}” wygasł. Możesz w każdej chwili wrócić do Klubu VIP.`,
        email: true,
    });
    await notifyVipAdmins("Subskrypcja VIP zakończona", `${sub.user.fullName}: pakiet „${sub.plan.name}”.`);
}

/** Klient wyłączył automatyczne odnawianie (informacja dla administratorów). */
export async function notifyVipRenewalTurnedOff(subscriptionId: string): Promise<void> {
    const sub = await loadSubscription({ id: subscriptionId }).catch(() => null);
    if (!sub) return;
    await notifyVipAdmins("Klient wyłączył odnawianie VIP", `${sub.user.fullName}: pakiet „${sub.plan.name}” kończy się ${vipDate(sub.expiresAt)}.`);
}

/** Salon dodał darmową wizytę w bieżącym okresie. */
export async function notifyVipBonusVisit(subscriptionId: string): Promise<void> {
    const sub = await loadSubscription({ id: subscriptionId }).catch(() => null);
    if (!sub) return;
    await notifyVipClient(sub.userId, {
        title: "Dodatkowa wizyta w pakiecie",
        message: `Salon dodał Ci darmową wizytę. Wykorzystaj ją do ${vipDate(sub.expiresAt)}.`,
    });
}

/** Po wykorzystaniu ostatniej wizyty z puli: informacja, od kiedy jest nowa pula. */
export async function notifyIfVipPoolExhausted(userId: string): Promise<void> {
    try {
        const b = await getSubscriptionBenefitBalance(userId);
        if (!b.hasActiveSubscription || !b.expiresAt) return;
        if (b.fullServicesRemaining > 0 || b.refreshServicesRemaining > 0) return;
        await notifyVipClient(userId, {
            title: "Wykorzystano pulę pakietu VIP",
            message: `To była ostatnia wizyta z pakietu w tym okresie. Nowa pula od ${vipDate(b.expiresAt)}.`,
        });
    } catch (err: unknown) {
        console.error("[VIP] Błąd sprawdzenia puli pakietu:", err);
    }
}

export const VIP_ENDING_TITLE = "Pakiet VIP wkrótce się kończy";
export const VIP_UNUSED_TITLE = "Niewykorzystane wizyty z pakietu";

/**
 * Przypomnienia z crona (raz na okres): koniec pakietu bez odnowienia za ≤3 dni
 * oraz niewykorzystane wizyty przepadające za ≤3 dni.
 * @param now - Bieżący czas.
 */
export async function processVipReminders(now: Date = new Date()): Promise<{ ending: number; unused: number }> {
    const soon = new Date(now.getTime() + 3 * DAY_MS);
    const subs = await prisma.userSubscription.findMany({
        where: { status: { in: ["ACTIVE", "PAUSED"] }, expiresAt: { gt: now, lte: soon } },
        select: { id: true, userId: true, status: true, cancelAtPeriodEnd: true, expiresAt: true, currentPeriodStart: true, plan: { select: { name: true } } },
    });
    let ending = 0;
    let unused = 0;
    for (const sub of subs) {
        const since = sub.currentPeriodStart ?? new Date(sub.expiresAt.getTime() - 30 * DAY_MS);
        const sent = await prisma.notification.findMany({
            where: { userId: sub.userId, type: "SUBSCRIPTION", title: { in: [VIP_ENDING_TITLE, VIP_UNUSED_TITLE] }, createdAt: { gte: since } },
            select: { title: true },
        });
        const has = (t: string) => sent.some((n) => n.title === t);
        const notRenewing = sub.cancelAtPeriodEnd || sub.status === "PAUSED";

        if (notRenewing && !has(VIP_ENDING_TITLE)) {
            await notifyVipClient(sub.userId, {
                title: VIP_ENDING_TITLE,
                message: `Pakiet „${sub.plan.name}” kończy się ${vipDate(sub.expiresAt)} i nie odnowi się automatycznie. Włącz odnawianie, jeśli chcesz zostać w Klubie VIP.`,
                email: true,
            });
            ending++;
        }

        if (!has(VIP_UNUSED_TITLE)) {
            const b = await getSubscriptionBenefitBalance(sub.userId);
            if (b.fullServicesRemaining > 0 || b.refreshServicesRemaining > 0) {
                await notifyVipClient(sub.userId, {
                    title: VIP_UNUSED_TITLE,
                    message: `Masz jeszcze ${vipPoolText(b.fullServicesRemaining, b.refreshServicesRemaining)} z pakietu. Niewykorzystane przepadną ${vipDate(sub.expiresAt)}.`,
                });
                unused++;
            }
        }
    }
    return { ending, unused };
}
