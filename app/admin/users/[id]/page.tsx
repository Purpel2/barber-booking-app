import { notFound } from "next/navigation";
import { getUserProfile360 } from "../actions";
import UserDetailClient from "./UserDetailClient";
import { requirePagePermission } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/has-permission";

interface PageProps {
    params: Promise<{ id: string }>;
}

/** Tytuł karty przeglądarki z imieniem i nazwiskiem klienta. */
export async function generateMetadata({ params }: PageProps) {
    const { id } = await params;
    const profile = await getUserProfile360(id);
    return {
        title: profile ? `${profile.fullName} · Karta klienta` : "Profil Klienta",
    };
}

/** Karta klienta w panelu: wymaga VIEW_CUSTOMERS, zwraca 404 dla nieistniejącego klienta. */
export default async function UserDetailPage({ params }: PageProps) {
    const viewer = await requirePagePermission("VIEW_CUSTOMERS", "/admin/users");
    const { id } = await params;
    const profile = await getUserProfile360(id);

    if (!profile) {
        notFound();
    }

    return <UserDetailClient initialProfile={profile} canManageCodes={hasPermission(viewer, "MANAGE_SERVICES")} />;
}
