import { Banknote, CreditCard } from "lucide-react";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { paymentBadgeFor } from "@/lib/ui/status-tones";

/**
 * Etykieta płatności wspólna dla profilu klienta i rejestru rezerwacji.
 * Ten sam styl co etykiety statusu; ikona pokazuje kartę albo gotówkę.
 */
export function PaymentBadge({ method, status, className = "" }: { method: string; status: string; className?: string }) {
    const b = paymentBadgeFor(method, status);
    const Icon = b.kind === "card" ? CreditCard : Banknote;
    return (
        <StatusBadge tone={b.tone} className={className}>
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{b.label}</span>
        </StatusBadge>
    );
}
