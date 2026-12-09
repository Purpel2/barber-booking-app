import { Crown } from "lucide-react";
import { vipBalanceText, type VipBalanceSummary } from "@/lib/membership/vip-booking";

/** Pasek salda Klubu VIP (cennik, rezerwacja): plan, pozostałe wizyty i odświeżenia, data odnowienia puli. */
export function VipBalanceBar({ vip, className = "", testId }: { vip: VipBalanceSummary; className?: string; testId?: string }) {
    return (
        <div className={`flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 ${className}`} data-testid={testId}>
            <span className="shrink-0 rounded-xl bg-primary p-2 text-on-primary" aria-hidden>
                <Crown className="w-4 h-4" />
            </span>
            <div className="min-w-0">
                <p className="text-sm font-bold text-on-surface">
                    Klub VIP · {vip.planName}: <span className="font-semibold">{vipBalanceText(vip)}</span>
                </p>
                <p className="text-xs text-on-surface-variant mt-0.5">Z pakietu: jedna usługa główna na wizytę.</p>
            </div>
        </div>
    );
}
