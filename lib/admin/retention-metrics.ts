export interface RetentionVisit {
    id: string;
    userId: string;
    barberId: string;
    startTime: Date;
    endTime: Date;
    createdAt: Date;
    status: string;
}

export interface BarberRetention {
    barberId: string;
    completed: number;
    noShows: number;
    noShowRate: number | null;
    rebooked: number;
    rebookRate: number | null;
    returnEligible: number;
    returned: number;
    returnRate: number | null;
}

const DAY = 86_400_000;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

/**
 * @param periodVisits wizyty barberów z okresu (start w okresie)
 * @param followUps kolejne wizyty tych klientów (dowolny barber, bez anulowanych) — co najmniej 42 dni po końcu okresu, jeśli dostępne
 */
export function computeBarberRetention(periodVisits: RetentionVisit[], followUps: RetentionVisit[], now: Date): BarberRetention[] {
    const byUser = new Map<string, RetentionVisit[]>();
    for (const v of followUps) {
        if (v.status === "CANCELLED") continue;
        const list = byUser.get(v.userId) ?? [];
        list.push(v);
        byUser.set(v.userId, list);
    }
    for (const list of byUser.values()) list.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

    const out = new Map<string, BarberRetention>();
    const get = (id: string) =>
        out.get(id) ??
        out
            .set(id, { barberId: id, completed: 0, noShows: 0, noShowRate: null, rebooked: 0, rebookRate: null, returnEligible: 0, returned: 0, returnRate: null })
            .get(id)!;

    for (const v of periodVisits) {
        const b = get(v.barberId);
        if (v.status === "NO_SHOW") {
            b.noShows++;
            continue;
        }
        if (v.status !== "COMPLETED") continue;
        b.completed++;
        const next = (byUser.get(v.userId) ?? []).find((x) => x.id !== v.id && x.startTime.getTime() > v.startTime.getTime());
        if (next && next.createdAt.getTime() <= v.endTime.getTime() + DAY) b.rebooked++;
        if (now.getTime() - v.startTime.getTime() >= 42 * DAY) {
            b.returnEligible++;
            if (next && next.startTime.getTime() - v.startTime.getTime() <= 42 * DAY) b.returned++;
        }
    }
    for (const b of out.values()) {
        b.noShowRate = pct(b.noShows, b.completed + b.noShows);
        b.rebookRate = pct(b.rebooked, b.completed);
        b.returnRate = pct(b.returned, b.returnEligible);
    }
    return [...out.values()];
}
