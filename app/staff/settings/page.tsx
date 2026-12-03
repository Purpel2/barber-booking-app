import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { parseStaffSettings } from "@/lib/staff/settings";
import { SECTION_LABEL } from "../_lib/ui";
import { StaffSettingsForm } from "./_components/StaffSettingsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ustawienia" };

/** Ustawienia stanowiska: powiadomienia, tryb stanowiska, maskowanie kwot, zdjęcie profilowe. */
export default async function StaffSettingsPage() {
    const user = await assertStaffOrAdmin();
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { staffSettings: true, email: true, avatarUrl: true, fullName: true } });
    return (
        <main className="max-w-3xl mx-auto px-4 md:px-6 py-6 space-y-5">
            <div>
                <p className={SECTION_LABEL}>Stanowisko</p>
                <h1 className="font-headline text-2xl font-black">Ustawienia</h1>
                <p className="text-sm text-on-surface-variant mt-1">Grafik bazowy i przerwę obiadową ustala salon w panelu.</p>
            </div>
            <StaffSettingsForm
                initial={parseStaffSettings(row?.staffSettings)}
                email={row?.email ?? null}
                avatarUrl={row?.avatarUrl ?? null}
                fullName={row?.fullName ?? user.fullName}
            />
        </main>
    );
}
