export interface HeatmapVisit {
    dayOfWeek: number;
    startMinute: number;
    endMinute: number;
}

export interface HeatmapCell {
    dayOfWeek: number;
    hour: number;
    percent: number;
    bookedMinutes: number;
}

/** Mapa obłożenia dzień tygodnia × godzina: średni odsetek zajętych barberów w godzinach otwarcia z podanej liczby tygodni. */
export function buildOccupancyHeatmap(input: {
    visits: HeatmapVisit[];
    opening: { dayOfWeek: number; isOpen: boolean; openMinute: number; closeMinute: number }[];
    barberCount: number;
    weeks: number;
}): { hours: number[]; cells: HeatmapCell[] } {
    const open = input.opening.filter((o) => o.isOpen && o.closeMinute > o.openMinute && !(o.openMinute === 0 && o.closeMinute === 1440));
    const minH = open.length ? Math.floor(Math.min(...open.map((o) => o.openMinute)) / 60) : 9;
    const maxH = open.length ? Math.ceil(Math.max(...open.map((o) => o.closeMinute)) / 60) : 20;
    const hours = Array.from({ length: Math.max(0, maxH - minH) }, (_, i) => minH + i);
    const booked = new Map<string, number>();
    for (const v of input.visits) {
        for (const h of hours) {
            const overlap = Math.min(v.endMinute, (h + 1) * 60) - Math.max(v.startMinute, h * 60);
            if (overlap > 0) booked.set(`${v.dayOfWeek}:${h}`, (booked.get(`${v.dayOfWeek}:${h}`) ?? 0) + overlap);
        }
    }
    const cells: HeatmapCell[] = [];
    for (let d = 1; d <= 7; d++) {
        const o = open.find((x) => x.dayOfWeek === d);
        for (const h of hours) {
            const openMin = o ? Math.max(0, Math.min(o.closeMinute, (h + 1) * 60) - Math.max(o.openMinute, h * 60)) : 0;
            const capacity = openMin * input.barberCount * input.weeks;
            const b = booked.get(`${d}:${h}`) ?? 0;
            cells.push({ dayOfWeek: d, hour: h, bookedMinutes: b, percent: capacity > 0 ? Math.min(100, Math.round((b / capacity) * 100)) : -1 });
        }
    }
    return { hours, cells };
}
