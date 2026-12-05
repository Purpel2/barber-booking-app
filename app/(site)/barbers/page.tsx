import Newsletter from '@/app/components/newsletter';
import { prisma } from "@/lib/prisma";
import BarberItem from "./BarberItem";

export const metadata = { title: "Barberzy", description: "Poznaj barberów Fresh Cut i umów się do wybranej osoby." };

export const revalidate = 3600;

/**
 * Strona zespołu: aktywni barberzy alfabetycznie, każdy w sekcji BarberItem ze średnią ocen z opinii.
 * Bez barberów pokazuje komunikat, że zespół pojawi się wkrótce.
 */
export default async function BarbersPage() {
    const [barbers, ratingRows] = await Promise.all([
        prisma.barber.findMany({
            where: { isActive: true },
            include: { profile: true },
            orderBy: { name: "asc" },
        }),
        prisma.review.groupBy({
            by: ["barberId"],
            where: { isApproved: true },
            _avg: { rating: true },
            _count: { _all: true },
        }),
    ]);
    const ratings = new Map(
        ratingRows
            .filter((r) => r.barberId && r._avg.rating != null && r._count._all > 0)
            .map((r) => [r.barberId as string, { average: Math.round(r._avg.rating! * 10) / 10, count: r._count._all }])
    );

    return (
        <div className="min-h-screen">
            <header className="pt-8 sm:pt-10 md:pt-12 pb-8 px-8 lg:px-20 max-w-7xl mx-auto border-b border-outline-variant/10">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 lg:gap-16">

                    <div className="max-w-2xl">
                        <span className="font-label text-primary tracking-eyebrow text-xs uppercase mb-4 block">
                            Ekipa Fresh Cut
                        </span>
                        <h1 className="font-headline text-6xl md:text-8xl font-black tracking-tighter leading-none text-on-surface">
                            Poznaj<br /> nasz
                            <span className="text-primary italic font-black"> skład</span>
                        </h1>
                    </div>

                    <div className="max-w-md lg:pb-3">
                        <p className="font-body text-on-surface-variant text-lg leading-relaxed">
                            Zobacz, kto u nas odpowiada za dobre cięcia. Każdy z nas ma swoje ulubione style i techniki, ale cel mamy ten sam – zależy nam, żebyś po wyjściu z fotela wyglądał i czuł się świetnie.
                        </p>
                    </div>

                </div>
            </header>

            <div className="px-8 lg:px-12 py-16 md:py-20 max-w-380 mx-auto flex flex-col gap-24 md:gap-32">
                {barbers.length === 0 ? (
                    <p className="text-center text-on-surface-variant text-lg py-20">Zespół przedstawimy tu wkrótce.</p>
                ) : (
                    barbers.map((barber, index) => (
                        <BarberItem key={barber.id} barber={barber} index={index} rating={ratings.get(barber.id) ?? null} />
                    ))
                )}
            </div>
            <Newsletter />
        </div>
    );
}
