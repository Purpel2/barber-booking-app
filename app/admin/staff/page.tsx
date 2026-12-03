import { getStaffMembers, getStaffServiceOptions, getStaffRoles, getStaffInvitationsAction } from "./actions";
import { listScheduleExceptionsAction } from "./exception-actions";
import { toWarsawDayKey } from "@/lib/db/locks";
import StaffClient from "./StaffClient";
import { requirePagePermission } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/has-permission";
import { loadTimeOffRequests } from "@/lib/staff/time-off-data";

export const metadata = {
    title: "Pracownicy i Grafiki",
    description: "Profile zespołu, grafiki stałe, wyjątki w grafiku i zaproszenia pracowników.",
};

/**
 * Strona zespołu: pracownicy, grafiki, wyjątki i zaproszenia.
 */
export default async function AdminStaffPage(props: { searchParams: Promise<{ tab?: string }> }) {
    const admin = await requirePagePermission(["MANAGE_STAFF", "MANAGE_SCHEDULES"], "/admin/staff");
    const sp = await props.searchParams;
    const canReviewTimeOff = hasPermission(admin, "MANAGE_SCHEDULES");
    const [staff, exceptions, services, roles, invitations, timeOffRequests] = await Promise.all([
        getStaffMembers(),
        listScheduleExceptionsAction(),
        getStaffServiceOptions(),
        getStaffRoles(),
        getStaffInvitationsAction(),
        canReviewTimeOff ? loadTimeOffRequests({}, 60) : Promise.resolve([]),
    ]);

    return (
        <StaffClient
            initialStaff={staff}
            exceptions={exceptions}
            services={services}
            roles={roles}
            invitations={invitations}
            timeOffRequests={timeOffRequests}
            initialTab={sp.tab === "timeoff" ? "timeoff" : sp.tab === "exceptions" ? "exceptions" : sp.tab === "grafik" ? "month" : "team"}
            today={toWarsawDayKey(new Date())}
        />
    );
}
