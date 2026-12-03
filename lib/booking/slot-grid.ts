export const SLOT_STEP = 15;

export interface SlotGridFit {
    blockMinutes: number;
    idleMinutes: number;
    suggestions: number[];
}

/** Dopasowanie długości usługi do kroku siatki: ile minut zostanie bezczynnych i jakie długości by tego uniknęły. */
export function slotGridFit(duration: number, buffer: number, step = SLOT_STEP): SlotGridFit {
    const d = Math.max(0, Math.round(duration));
    const b = Math.max(0, Math.round(buffer));
    const blockMinutes = d + b;
    const rest = blockMinutes % step;
    const idleMinutes = rest === 0 ? 0 : step - rest;
    if (idleMinutes === 0) return { blockMinutes, idleMinutes, suggestions: [] };
    const down = d - rest;
    const up = d + idleMinutes;
    return { blockMinutes, idleMinutes, suggestions: [down, up].filter((v) => v >= 10) };
}
