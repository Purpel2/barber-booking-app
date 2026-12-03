export interface LaneInput {
    id: string;
    startMinute: number;
    endMinute: number;
}

export interface LaneSlot {
    lane: number;
    laneCount: number;
    hidden: boolean;
}

export interface LaneCluster {
    startMinute: number;
    endMinute: number;
    hiddenIds: string[];
}

/** Rozkłada nakładające się wizyty na tory w kolumnie (maks. `maxLanes`) i grupuje je w klastry. */
export function layoutLanes(items: LaneInput[], maxLanes = 3): { slots: Map<string, LaneSlot>; clusters: LaneCluster[] } {
    const sorted = [...items].sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute || a.id.localeCompare(b.id));
    const slots = new Map<string, LaneSlot>();
    const clusters: LaneCluster[] = [];

    let cluster: { members: { id: string; lane: number }[]; laneEnds: number[]; start: number; end: number } | null = null;

    const flush = () => {
        if (!cluster) return;
        const laneCount = cluster.laneEnds.length;
        const hiddenIds: string[] = [];
        for (const m of cluster.members) {
            const hidden = m.lane >= maxLanes;
            if (hidden) hiddenIds.push(m.id);
            slots.set(m.id, { lane: m.lane, laneCount: Math.min(laneCount, maxLanes), hidden });
        }
        clusters.push({ startMinute: cluster.start, endMinute: cluster.end, hiddenIds });
        cluster = null;
    };

    for (const it of sorted) {
        const end = Math.max(it.endMinute, it.startMinute + 1);
        if (!cluster || it.startMinute >= cluster.end) {
            flush();
            cluster = { members: [], laneEnds: [], start: it.startMinute, end };
        }
        let lane = cluster.laneEnds.findIndex((laneEnd) => laneEnd <= it.startMinute);
        if (lane === -1) {
            lane = cluster.laneEnds.length;
            cluster.laneEnds.push(end);
        } else {
            cluster.laneEnds[lane] = end;
        }
        cluster.members.push({ id: it.id, lane });
        cluster.end = Math.max(cluster.end, end);
    }
    flush();
    return { slots, clusters };
}
