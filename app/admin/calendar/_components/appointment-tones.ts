export type StatusToneKey = "CONFIRMED" | "PENDING_ONLINE" | "COMPLETED" | "NO_SHOW" | "CANCELLED";

export const STATUS_TONES: Record<StatusToneKey, { tile: string; dot: string; label: string }> = {
    CONFIRMED: { tile: "bg-info-bg border-info/60 text-on-surface", dot: "bg-info", label: "Potwierdzona / w trakcie" },
    PENDING_ONLINE: { tile: "bg-warning-bg border-warning/60 text-warning-fg", dot: "bg-warning", label: "Czeka na płatność online" },
    COMPLETED: { tile: "bg-success-bg border-success/70 text-success-fg", dot: "bg-success", label: "Zrealizowana" },
    NO_SHOW: { tile: "bg-danger-bg border-danger text-danger-fg", dot: "bg-danger", label: "No-show" },
    CANCELLED: { tile: "bg-surface-container-lowest/80 border-surface-container-high text-on-surface-variant/60 line-through opacity-60", dot: "bg-on-surface-variant", label: "Anulowana" },
};

/** Klucz koloru wizyty według statusu i płatności (nieobecność, odwołana, zakończona, czeka na płatność online, potwierdzona). */
export function statusToneKey(apt: { status: string; paymentStatus: string; paymentMethod: string }): StatusToneKey {
    if (apt.status === "NO_SHOW") return "NO_SHOW";
    if (apt.status === "CANCELLED") return "CANCELLED";
    if (apt.status === "COMPLETED") return "COMPLETED";
    if (apt.paymentStatus === "PENDING" && apt.paymentMethod === "ONLINE") return "PENDING_ONLINE";
    return "CONFIRMED";
}

export const BARBER_TONES = [
    { tile: "border-info/70 bg-info-bg text-info-fg", dot: "bg-info" },
    { tile: "border-warning/70 bg-warning-bg text-warning-fg", dot: "bg-warning" },
    { tile: "border-success/70 bg-success-bg text-success-fg", dot: "bg-success" },
    { tile: "border-chart-3/70 bg-chart-3/15 text-on-surface", dot: "bg-chart-3" },
    { tile: "border-chart-7/70 bg-chart-7/15 text-on-surface", dot: "bg-chart-7" },
    { tile: "border-chart-2/70 bg-chart-2/15 text-on-surface", dot: "bg-chart-2" },
];

/**
 * Wizyta po czasie, której nikt nie zamknął w kasie (ta sama reguła co licznik „Kalendarz” w menu):
 * koniec minął, a status to wciąż „potwierdzona” albo „w trakcie”.
 */
export function isUnsettled(apt: { status: string; endTime: string | Date }, nowMs: number): boolean {
    return (apt.status === "CONFIRMED" || apt.status === "IN_PROGRESS") && new Date(apt.endTime).getTime() <= nowMs;
}
