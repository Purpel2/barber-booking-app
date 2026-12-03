import { prisma } from "@/lib/prisma";

type Key = string;
/** Data i godzina wizyty w etykiecie dziennika, np. „25.11 14:30”. */
const keyOf = (entity: string, id: string): Key => `${entity}:${id}`;
const short = (id: string) => id.slice(-8);

const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** „25.11, 14:30” → „25.11 14:30”. */
export function formatVisitWhen(d: Date): string {
    return dateFmt.format(d).replace(",", "");
}

/** Etykieta użytkownika w dzienniku zdarzeń: klient albo pracownik z imieniem i nazwiskiem. */
export function userEntityLabel(u: { fullName: string | null; role: string; deletedAt?: Date | null }): string {
    if (u.deletedAt) return "Konto usunięte";
    return `${u.role === "USER" ? "Klient" : "Pracownik"}: ${u.fullName?.trim() || "bez nazwy"}`;
}

const DELETED: Record<string, string> = {
    User: "Konto usunięte",
    Reservation: "Wizyta usunięta",
    Transaction: "Transakcja usunięta",
    Barber: "Barber usunięty",
    Service: "Usługa usunięta",
    Promotion: "Promocja usunięta",
    MembershipPlan: "Pakiet usunięty",
    UserSubscription: "Subskrypcja usunięta",
    StaffRole: "Rola usunięta",
    Review: "Opinia usunięta",
    ContactInquiry: "Wiadomość usunięta",
    TimeOffRequest: "Wniosek usunięty",
    PortfolioItem: "Zdjęcie usunięte",
};

/** Czytelne etykiety obiektów z wpisów dziennika (np. klient, wizyta, transakcja), wczytane zbiorczo z bazy. */
export async function resolveAuditEntityLabels(rows: { entity: string; entityId?: string | null }[]): Promise<Map<Key, string>> {
    const ids = new Map<string, Set<string>>();
    for (const r of rows) {
        if (!r.entityId || !(r.entity in DELETED)) continue;
        if (!ids.has(r.entity)) ids.set(r.entity, new Set());
        ids.get(r.entity)!.add(r.entityId);
    }
    const out = new Map<Key, string>();
    const list = (e: string) => [...(ids.get(e) ?? [])];
    const jobs: Promise<void>[] = [];
    const run = (entity: string, fn: (idList: string[]) => Promise<void>) => {
        const idList = list(entity);
        if (idList.length) jobs.push(fn(idList).catch(() => undefined));
    };

    run("User", async (idList) => {
        const users = await prisma.user.findMany({ where: { id: { in: idList } }, select: { id: true, fullName: true, role: true, deletedAt: true } });
        for (const u of users) out.set(keyOf("User", u.id), userEntityLabel(u));
    });
    run("Reservation", async (idList) => {
        const rs = await prisma.reservation.findMany({ where: { id: { in: idList } }, select: { id: true, startTime: true, user: { select: { fullName: true } } } });
        for (const r of rs) out.set(keyOf("Reservation", r.id), `Wizyta ${formatVisitWhen(r.startTime)} · ${r.user.fullName || "Klient"}`);
    });
    run("Transaction", async (idList) => {
        const ts = await prisma.transaction.findMany({ where: { OR: [{ id: { in: idList } }, { number: { in: idList } }] }, select: { id: true, number: true } });
        for (const t of ts) {
            out.set(keyOf("Transaction", t.id), `Transakcja ${t.number}`);
            out.set(keyOf("Transaction", t.number), `Transakcja ${t.number}`);
        }
    });
    const byName = (entity: string, prefix: string, find: (idList: string[]) => Promise<{ id: string; name: string }[]>) =>
        run(entity, async (idList) => {
            for (const r of await find(idList)) out.set(keyOf(entity, r.id), `${prefix}: ${r.name}`);
        });
    byName("Barber", "Barber", (idList) => prisma.barber.findMany({ where: { id: { in: idList } }, select: { id: true, name: true } }));
    byName("Service", "Usługa", (idList) => prisma.service.findMany({ where: { id: { in: idList } }, select: { id: true, name: true } }));
    byName("Promotion", "Promocja", (idList) => prisma.promotion.findMany({ where: { id: { in: idList } }, select: { id: true, name: true } }));
    byName("MembershipPlan", "Pakiet", (idList) => prisma.membershipPlan.findMany({ where: { id: { in: idList } }, select: { id: true, name: true } }));
    byName("StaffRole", "Rola", (idList) => prisma.staffRole.findMany({ where: { id: { in: idList } }, select: { id: true, name: true } }));
    run("UserSubscription", async (idList) => {
        const subs = await prisma.userSubscription.findMany({ where: { id: { in: idList } }, select: { id: true, plan: { select: { name: true } }, user: { select: { fullName: true } } } });
        for (const s of subs) out.set(keyOf("UserSubscription", s.id), `Subskrypcja ${s.plan.name} · ${s.user.fullName || "Klient"}`);
    });
    run("Review", async (idList) => {
        const rs = await prisma.review.findMany({ where: { id: { in: idList } }, select: { id: true, rating: true, user: { select: { fullName: true } } } });
        for (const r of rs) out.set(keyOf("Review", r.id), `Opinia ${r.rating}★ · ${r.user?.fullName || "Klient"}`);
    });
    run("ContactInquiry", async (idList) => {
        const rs = await prisma.contactInquiry.findMany({ where: { id: { in: idList } }, select: { id: true, name: true, subject: true } });
        for (const r of rs) out.set(keyOf("ContactInquiry", r.id), `Wiadomość: ${r.subject} · ${r.name}`);
    });
    run("TimeOffRequest", async (idList) => {
        const rs = await prisma.timeOffRequest.findMany({ where: { id: { in: idList } }, select: { id: true, startDate: true, endDate: true, barber: { select: { name: true } } } });
        for (const r of rs) out.set(keyOf("TimeOffRequest", r.id), `Urlop ${r.barber.name}: ${r.startDate}${r.endDate !== r.startDate ? ` – ${r.endDate}` : ""}`);
    });

    await Promise.all(jobs);

    for (const [entity, set] of ids) {
        for (const id of set) if (!out.has(keyOf(entity, id))) out.set(keyOf(entity, id), `${DELETED[entity]} (#${short(id)})`);
    }
    return out;
}

export const auditLabelKey = keyOf;
