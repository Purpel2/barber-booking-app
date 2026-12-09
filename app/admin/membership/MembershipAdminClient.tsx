"use client";

import { useState } from "react";
import { ListChecks, Settings2, Users } from "lucide-react";
import { PageHeader } from "@/app/admin/_kit/ui";
import type { AdminMembershipPlanItem, SubscriberItem, VipServiceItem } from "./actions";
import { SubscribersPanel } from "./_components/SubscribersPanel";
import { PlansPanel } from "./_components/PlansPanel";
import { VipServicesPanel } from "./_components/VipServicesPanel";

/** Klub VIP: subskrybenci (widok główny – sprzedaż wyłącznie online), usługi w pakiecie i ustawienia pakietów. */
export default function MembershipAdminClient({
    initialPlans,
    subscribers,
    vipServices,
    popularThreshold,
}: {
    initialPlans: AdminMembershipPlanItem[];
    subscribers: SubscriberItem[];
    vipServices: VipServiceItem[];
    popularThreshold: number | null;
}) {
    const [tab, setTab] = useState<"subscribers" | "services" | "plans">("subscribers");
    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader title="Klub VIP" subtitle="Członkowie klubu i ich korzyści" />
            <div role="tablist" aria-label="Sekcje Klubu VIP" className="flex gap-2 overflow-x-auto pb-1">
                {([
                    ["subscribers", `Subskrybenci (${subscribers.length})`, Users],
                    ["services", "Usługi w pakiecie", ListChecks],
                    ["plans", "Ustawienia pakietów", Settings2],
                ] as const).map(([id, label, Icon]) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        onClick={() => setTab(id)}
                        className={`min-h-11 px-4 shrink-0 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            tab === id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant"
                        }`}
                    >
                        <Icon className="w-4 h-4" aria-hidden /> {label}
                    </button>
                ))}
            </div>
            {tab === "subscribers" && <SubscribersPanel initial={subscribers} />}
            {tab === "services" && <VipServicesPanel services={vipServices} />}
            {tab === "plans" && <PlansPanel plans={initialPlans} popularThreshold={popularThreshold} />}
        </div>
    );
}
