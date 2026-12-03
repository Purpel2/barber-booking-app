import type { StatusTone } from "@/app/admin/_kit/ui/StatusBadge";

export const RESERVATION_STATUS_BADGE: Record<string, { tone: StatusTone; label: string; pulse?: boolean }> = {
  PENDING_PAYMENT: { tone: "warning", label: "Oczekuje na płatność" },
  CONFIRMED: { tone: "primary", label: "Umówiona" },
  IN_PROGRESS: { tone: "primary", label: "W realizacji", pulse: true },
  COMPLETED: { tone: "success", label: "Zakończona" },
  CANCELLED: { tone: "muted", label: "Anulowana" },
  NO_SHOW: { tone: "danger", label: "Nieobecność" },
};

/**
 * Ton licznika ostrzeżeń za nieobecność: 0 → zielony, poniżej limitu → bursztynowy,
 * limit osiągnięty → czerwony (konto zablokowane).
 */
export function noShowTone(count: number, limit: number): StatusTone {
  if (count <= 0) return "success";
  if (limit > 0 && count >= limit) return "danger";
  return "warning";
}

/** Ton licznika wykorzystania (np. wizyty w pakiecie): zwykły, a na limicie ostrzeżenie. */
export function usageTone(used: number, limit: number): StatusTone {
  return limit > 0 && used >= limit ? "warning" : "neutral";
}

export const CLIENT_STATUS_BADGE = {
  ACTIVE: { tone: "success", label: "Aktywne" },
  BLOCKED: { tone: "danger", label: "Zablokowane" },
  ARCHIVED: { tone: "muted", label: "Zarchiwizowane" },
} as const satisfies Record<string, { tone: StatusTone; label: string }>;

export const PROMOTION_STATUS_BADGE = {
  ACTIVE: { tone: "success", label: "Aktywna" },
  EXPIRED: { tone: "warning", label: "Wygasła" },
  DISABLED: { tone: "muted", label: "Wyłączona" },
} as const satisfies Record<string, { tone: StatusTone; label: string }>;

/** Etykieta płatności (metoda i status) dla /profile/appointments i /admin/reservations. */
export function paymentBadgeFor(method: string, status: string): { tone: StatusTone; label: string; kind: "card" | "cash" } {
    const online = method === "ONLINE";
    if (status === "REFUNDED") return { tone: "muted", label: "Zwrócono", kind: online ? "card" : "cash" };
    if (status === "FAILED") return { tone: "danger", label: "Płatność nieudana", kind: online ? "card" : "cash" };
    if (status === "PAID") return { tone: "success", label: online ? "Opłacono online" : "Opłacono w salonie", kind: online ? "card" : "cash" };
    return online ? { tone: "warning", label: "Oczekuje na płatność online", kind: "card" } : { tone: "neutral", label: "Do zapłaty w salonie", kind: "cash" };
}
