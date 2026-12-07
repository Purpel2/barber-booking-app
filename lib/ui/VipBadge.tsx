import { Crown } from "lucide-react";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";

/**
 * Etykieta wizyty rozliczonej z pakietu Klubu VIP.
 * @param benefitType - Rodzaj wykorzystanej korzyści: FULL_SERVICE albo REFRESH_SERVICE.
 * @param className - Dodatkowe klasy.
 */
export function VipBadge({ benefitType, className = "" }: { benefitType: string; className?: string }) {
    return (
        <StatusBadge tone="primary" className={className}>
            <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{benefitType === "REFRESH_SERVICE" ? "VIP · odświeżenie" : "VIP · pełna wizyta"}</span>
        </StatusBadge>
    );
}
