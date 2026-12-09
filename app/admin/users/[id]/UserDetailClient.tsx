"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { UserProfile360Data } from "../actions";
import { RebookClientModal } from "../_components/RebookClientModal";
import { ClientHeader } from "./_components/ClientHeader";
import { OverviewTab } from "./_components/OverviewTab";
import { VisitHistoryTab } from "./_components/VisitHistoryTab";
import { FinancesTab } from "./_components/FinancesTab";
import { GdprTab } from "./_components/GdprTab";
import { ClientMessageComposer } from "./_components/ClientMessageComposer";
import { PersonalCodeModal } from "./_components/PersonalCodeModal";

type Tab = "overview" | "visits" | "finances" | "gdpr";

/** Karta klienta: nagłówek z akcjami i cztery zakładki. */
export default function UserDetailClient({ initialProfile, canManageCodes = false }: { initialProfile: UserProfile360Data; canManageCodes?: boolean }) {
    const [profile, setProfile] = useState(initialProfile);
    const [tab, setTab] = useState<Tab>("overview");
    const [messageOpen, setMessageOpen] = useState(false);
    const [rebookOpen, setRebookOpen] = useState(false);
    const [codeOpen, setCodeOpen] = useState(false);

    const tabs: [Tab, string][] = [
        ["overview", "Podgląd i dane"],
        ["visits", `Historia wizyt (${profile.reservations.length})`],
        ...(profile.canViewFinances ? ([["finances", "Finanse"]] as [Tab, string][]) : []),
        ["gdpr", "RODO i zgody"],
    ];

    return (
        <div className="space-y-4 pb-12 min-w-0">
            <Link href="/admin/users" className="min-h-11 inline-flex items-center gap-2 text-xs font-bold text-on-surface-variant hover:text-on-surface">
                <ArrowLeft className="w-4 h-4" aria-hidden /> Baza klientów
            </Link>

            <ClientHeader profile={profile} setProfile={setProfile} onMessage={() => setMessageOpen(true)} onRebook={() => setRebookOpen(true)} onDiscountCode={canManageCodes ? () => setCodeOpen(true) : undefined} />

            <div role="tablist" aria-label="Sekcje karty klienta" className="flex gap-2 overflow-x-auto pb-1">
                {tabs.map(([id, label]) => (
                    <button
                        key={id}
                        id={`tab-${id}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        aria-controls={`panel-${id}`}
                        onClick={() => setTab(id)}
                        className={`min-h-11 px-4 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            tab === id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant"
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
                {tab === "overview" && <OverviewTab profile={profile} setProfile={setProfile} />}
                {tab === "visits" && <VisitHistoryTab reservations={profile.reservations} />}
                {tab === "finances" && <FinancesTab profile={profile} />}
                {tab === "gdpr" && <GdprTab profile={profile} setProfile={setProfile} />}
            </div>

            <ClientMessageComposer
                isOpen={messageOpen}
                onClose={() => setMessageOpen(false)}
                userId={profile.id}
                clientName={profile.fullName}
                hasEmail={Boolean(profile.email)}
                optedOut={Boolean(profile.marketing.optOutAt)}
            />
            {codeOpen && <PersonalCodeModal userId={profile.id} clientName={profile.fullName} clientEmail={profile.email} onClose={() => setCodeOpen(false)} />}
            <RebookClientModal
                userId={rebookOpen ? profile.id : null}
                onClose={() => setRebookOpen(false)}
                onBooked={() => window.location.reload()}
            />
        </div>
    );
}
