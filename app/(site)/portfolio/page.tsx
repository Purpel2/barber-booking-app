import { prisma } from "@/lib/prisma";
import { resolveBarberParam } from "@/lib/barbers/slug-server";
import PortfolioClient from "./PortfolioClient";

export const metadata = { title: "Portfolio", description: "Zdjęcia fryzur i bród zrobionych w salonie." };

export const revalidate = 86400;

/**
 * Strona portfolio: opublikowane zdjęcia prac aktywnych barberów z filtrem barbera.
 * Parametr `?barber=` (slug albo id) ustawia filtr startowy.
 */
export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ barber?: string | string[] }> }) {
    const { barber } = await searchParams;
    const [barbers, portfolioItems] = await Promise.all([
        prisma.barber.findMany({
            where: { isActive: true },
            select: { id: true, slug: true, name: true, imageUrl: true },
            orderBy: { name: "asc" }
        }),
        prisma.portfolioItem.findMany({
            where: { status: "PUBLISHED", barber: { isActive: true } },
            select: { id: true, barberId: true, imageUrl: true },
            orderBy: { createdAt: "desc" }
        })
    ]);

    return (
        <PortfolioClient initialBarbers={barbers} initialItems={portfolioItems} initialBarberId={(await resolveBarberParam(typeof barber === "string" ? barber : null)) ?? undefined} />
    );
}