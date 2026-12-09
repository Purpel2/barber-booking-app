"use client";

import { useState } from "react";
import Link from "next/link";
import { HelpCircle, Inbox, MessageSquareQuote, Star } from "lucide-react";
import { PageHeader } from "@/app/admin/_kit/ui";
import type { CmsOverviewData } from "./actions";
import { ReviewsPanel } from "./_components/ReviewsPanel";
import { FaqPanel } from "./_components/FaqPanel";
import { ReviewPromptCard } from "./_components/ReviewPromptCard";
import { ReplyTemplatesPanel } from "./_components/ReplyTemplatesPanel";

export type CmsTab = "reviews" | "templates" | "faq";

/**
 * Moderacja opinii, formułki odpowiedzi i edycja FAQ.
 */
export default function CmsClient({
    initialData,
    initialTab = "reviews",
}: {
    initialData: CmsOverviewData;
    initialTab?: CmsTab;
}) {
    const [tab, setTab] = useState<CmsTab>(initialTab);
    const [templates, setTemplates] = useState(initialData.replyTemplates);
    const { stats } = initialData;

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Opinie i FAQ"
                subtitle={`Średnia ${stats.averageRating || "–"} z ${stats.totalReviews} opinii · ${stats.pendingReviewsCount} do moderacji`}
                actions={
                    <Link href="/admin/communications" className="min-h-11 px-3 rounded-xl border border-surface-container-high bg-surface-container text-xs font-bold text-on-surface inline-flex items-center gap-1.5 hover:border-primary/50">
                        <Inbox className="w-4 h-4 text-primary" aria-hidden /> Wiadomości od klientów
                    </Link>
                }
            />
            <div role="tablist" aria-label="Sekcje" className="flex flex-wrap gap-2">
                {([
                    ["reviews", `Opinie (${stats.totalReviews})`, Star],
                    ["templates", `Formułki (${templates.length})`, MessageSquareQuote],
                    ["faq", `FAQ (${initialData.faqItems.length})`, HelpCircle],
                ] as const).map(([id, label, Icon]) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        onClick={() => setTab(id)}
                        className={`min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            tab === id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant"
                        }`}
                    >
                        <Icon className="w-4 h-4" aria-hidden /> {label}
                    </button>
                ))}
            </div>
            {tab === "reviews" && (
                <div className="space-y-4">
                    <ReviewPromptCard initial={initialData.reviewPrompt} />
                    <ReviewsPanel initialReviews={initialData.reviews} templates={templates} />
                </div>
            )}
            {tab === "templates" && <ReplyTemplatesPanel initialTemplates={templates} onChange={setTemplates} />}
            {tab === "faq" && <FaqPanel initialItems={initialData.faqItems} />}
        </div>
    );
}
