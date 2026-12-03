import { createClient } from "@/utils/supabase/server";
import { prisma } from "@/lib/prisma";
import ContactClient from "./ContactClient";
import Newsletter from "@/app/components/newsletter";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";

export const metadata = { title: "Kontakt i dojazd", description: "Adres, godziny otwarcia, telefon i parking." };

export const revalidate = 60;

export interface WeekendSpecialOpening {
    date: string;
    barberName: string;
    hours: string;
}

/**
 * Strona kontaktu: dane salonu, godziny otwarcia z najbliższymi pracującymi weekendami, FAQ i formularz kontaktowy.
 */
export default async function ContactPage() {
    const supabase = await createClient();
    const {
        data: { user: authUser },
    } = await supabase.auth.getUser();

    let initialUserData = null;
    if (authUser) {
        const dbUser = await prisma.user.findUnique({
            where: { id: authUser.id },
            select: {
                fullName: true,
                email: true,
                phonePrefix: true,
                phoneBody: true,
            },
        });

        if (dbUser) {
            initialUserData = {
                fullName: dbUser.fullName,
                email: dbUser.email ?? "",
                phone: dbUser.phoneBody ? `${dbUser.phonePrefix || "+48"} ${dbUser.phoneBody}`.trim() : "",
            };
        }
    }

    const todayStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Warsaw",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());

    const upcomingOverrides = await prisma.barberDayOverride.findMany({
        where: {
            date: { gte: todayStr },
            isWorking: true,
        },
        include: {
            barber: { select: { name: true } },
        },
        orderBy: { date: "asc" },
        take: 6,
    });

    const weekendSpecialOpenings: WeekendSpecialOpening[] = upcomingOverrides
        .filter((o) => {
            const [y, m, d] = o.date.split("-").map(Number);
            const dateObj = new Date(y, m - 1, d);
            const day = dateObj.getDay();
            return day === 0 || day === 6;
        })
        .map((o) => {
            const startH = Math.floor(o.startMinute / 60).toString().padStart(2, "0");
            const startM = (o.startMinute % 60).toString().padStart(2, "0");
            const endH = Math.floor(o.endMinute / 60).toString().padStart(2, "0");
            const endM = (o.endMinute % 60).toString().padStart(2, "0");
            return {
                date: o.date,
                barberName: o.barber.name,
                hours: `${startH}:${startM} - ${endH}:${endM}`,
            };
        });

    const salon = await getPublicSalonProfile().catch(() => null);

    const dbFaq = await prisma.publicFaqItem.findMany({
        where: { isPublished: true },
        orderBy: [{ order: "asc" }, { createdAt: "asc" }],
        select: { question: true, answer: true },
    });

    return (
        <div className="bg-background text-on-surface font-body selection:bg-primary selection:text-on-primary min-h-screen flex flex-col justify-between">
            <div className="grow">
                <ContactClient
                    salon={salon}
                    initialUserData={initialUserData}
                    isLoggedIn={Boolean(authUser)}
                    weekendSpecialOpenings={weekendSpecialOpenings}
                    faqItems={dbFaq}
                />
            </div>
            <Newsletter />
        </div>
    );
}
