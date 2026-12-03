import { ReactNode } from "react";
import ProfileSidebar from "./_components/ProfileSidebar";
import ProfileScrollArea from "./_components/ProfileScrollArea";
import Footer from "@/app/components/footer";
import { getProfileData } from "./actions";
import { redirect } from "next/navigation";

/**
 * Funkcja ProfileLayout renderuje układ strony profilu użytkownika, w tym pasek boczny z informacjami o użytkowniku oraz główną zawartość strony.
 * Pobiera dane użytkownika, rezerwacje i subskrypcję z bazy danych i przekazuje je do komponentu ProfileSidebar.
 * @param children - Elementy JSX reprezentujące zawartość główną strony profilu.
 * @returns Zwraca element JSX reprezentujący układ strony profilu użytkownika.
 * @throws Jeśli użytkownik nie jest zalogowany, następuje przekierowanie do strony logowania.
 */
export default async function ProfileLayout({ children }: { children: ReactNode }) {
    const data = await getProfileData();

    if (!data || !data.user) {
        redirect("/login?redirect=/profile");
    }

    const { user, reservations, activeSubscription } = data;
    const now = new Date();
    const completedCount = reservations.filter(
        (r) => r.status === "CONFIRMED" && new Date(r.startTime) < now
    ).length;

    const isVip = Boolean(activeSubscription);

    return (
        <div className="min-h-[calc(100dvh-5rem)] lg:h-[calc(100dvh-5rem)] lg:overflow-hidden bg-background text-on-surface flex w-full">
            <ProfileSidebar
                user={{
                    id: user.id,
                    fullName: user.fullName || "Twoje konto",
                    email: user.email,
                    avatarUrl: user.avatarUrl,
                    isVip,
                    completedCount,
                }}
            />

            <ProfileScrollArea
                footer={
                    <div className="hidden lg:block">
                        <Footer />
                    </div>
                }
            >
                {children}
            </ProfileScrollArea>
        </div>
    );
}
