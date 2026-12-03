"use client";

import { useState } from "react";
import {
    AlertTriangle,
    Bell,
    FileText,
    Inbox,
    Megaphone,
} from "lucide-react";
import { PageHeader } from "@/app/admin/_kit/ui";
import type { CommunicationsData } from "./actions";
import type { InboxItem } from "./inbox-actions";
import { InboxPanel } from "./_components/InboxPanel";
import { CampaignComposer } from "./_components/CampaignComposer";
import { RemindersPanel } from "./_components/RemindersPanel";
import { EmergencyPanel } from "./_components/EmergencyPanel";
import { DeliveryLogsPanel } from "./_components/DeliveryLogsPanel";

interface CommunicationsClientProps {
    initialData: CommunicationsData;
    inbox: InboxItem[];
}

type Tab = "inbox" | "campaigns" | "reminders" | "emergency" | "logs";

/**
 * Komunikacja: jedna skrzynka wiadomości (formularz kontaktowy), kampanie do gotowych grup
 * ze zgodami, automatyczne przypomnienia, alert nieobecności, dziennik doręczeń.
 */
export default function CommunicationsClient({ initialData, inbox }: CommunicationsClientProps) {
    const newCount = inbox.filter((i) => i.status === "NEW").length;
    const [tab, setTab] = useState<Tab>(newCount > 0 ? "inbox" : "campaigns");

    const tabs: { id: Tab; label: string; icon: typeof Inbox }[] = [
        { id: "inbox", label: `Wiadomości${newCount ? ` (${newCount})` : ""}`, icon: Inbox },
        { id: "campaigns", label: "Kampanie", icon: Megaphone },
        { id: "reminders", label: "Przypomnienia", icon: Bell },
        { id: "emergency", label: "Nieobecność barbera", icon: AlertTriangle },
        { id: "logs", label: "Dziennik doręczeń", icon: FileText },
    ];

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Komunikacja"
                subtitle="Wiadomości, kampanie i przypomnienia"
            />
            <div role="tablist" aria-label="Sekcje komunikacji" className="flex flex-wrap gap-2">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => setTab(t.id)}
                        className={`min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            tab === t.id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant hover:text-on-surface"
                        }`}
                    >
                        <t.icon className="w-4 h-4" aria-hidden />
                        {t.label}
                    </button>
                ))}
            </div>

            {tab === "inbox" && <InboxPanel initialItems={inbox} />}
            {tab === "campaigns" && <CampaignComposer barbers={initialData.barbers} />}
            {tab === "reminders" && <RemindersPanel initialRules={initialData.reminderRules} />}
            {tab === "emergency" && <EmergencyPanel data={initialData} />}
            {tab === "logs" && <DeliveryLogsPanel initialLogs={initialData.initialDeliveryLogs} initialTotal={initialData.totalDeliveryLogsCount} />}
        </div>
    );
}
