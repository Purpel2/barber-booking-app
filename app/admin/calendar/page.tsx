import { getCalendarSalonData } from "./actions";
import { parseWalkInPrefill } from "@/lib/calendar/walkin-prefill";
import CalendarClient from "./CalendarClient";
import { parseCalendarQuickAction } from "@/lib/admin/command-palette";
import { toWarsawDayKey } from "@/lib/db/locks";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Kalendarz Salonu",
    description: "Wielostanowiskowy kalendarz wizyt z widokiem dnia i tygodnia.",
};

/** Kalendarz salonu (/admin/calendar). Startuje od dzisiejszego dnia w strefie Europe/Warsaw. */
export default async function AdminCalendarPage({ searchParams }: { searchParams: Promise<{ date?: string; prefill?: string; name?: string; phone?: string; services?: string; action?: string }> }) {
    await requirePagePermission("VIEW_SALON_CALENDAR", "/admin/calendar");
    const sp = await searchParams;
    const { date } = sp;
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : toWarsawDayKey(new Date());
    const initialData = await getCalendarSalonData(day, "day");

    return <CalendarClient initialData={initialData} walkInPrefill={parseWalkInPrefill(sp)} initialAction={parseCalendarQuickAction(sp.action)} />;
}
