"use client";

import Link from "next/link";
import { Card } from "@/app/admin/_kit/ui";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import { Users, Calendar } from "lucide-react";
import type { SalonAnalytics } from "@/lib/admin/salon-analytics";

interface AnalyticsBarberRankingProps {
    data: Pick<SalonAnalytics, "barberPerformance" | "canViewFinances">;
}

/** Ranking barberów dla okresu. */
export function AnalyticsBarberRanking({ data }: AnalyticsBarberRankingProps) {
    const { barberPerformance, canViewFinances } = data;

    return (
        <Card variant="default" padding="lg" className="flex flex-col justify-between">
            <div>
                <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-4">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <Users className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-xs font-headline font-bold uppercase tracking-wider text-on-surface">
                            Ranking Wydajności Barberów
                        </h2>
                    </div>
                </div>

                {barberPerformance.length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-8 text-center">
                        Brak danych pracowników dla wybranego okresu.
                    </p>
                ) : (
                    <div className="flex flex-col gap-2.5">
                        {barberPerformance.map((barber) => (
                            <div
                                key={barber.barberId}
                                className="flex items-center justify-between p-3 rounded-xl bg-surface-container-high/50 border border-surface-container-high hover:border-primary/30 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    <Avatar seed={barber.barberId}
                                        src={barber.imageUrl}
                                        name={barber.name}
                                        size="md"
                                        shape="rounded"
                                    />
                                    <div>
                                        <div className="text-xs font-bold text-on-surface">
                                            {barber.name}
                                        </div>
                                        <div className="text-xs text-on-surface-variant tabular-nums">
                                            {barber.appointmentsCount} obsłużonych wizyt
                                        </div>
                                    </div>
                                </div>
                                <div className="text-right">
                                    {canViewFinances ? (
                                        <>
                                            <div className="text-xs font-bold text-on-surface tabular-nums">
                                                {formatPLN(barber.revenue)}
                                            </div>
                                            <div className="text-xs text-on-surface-variant">
                                                obrót salonu
                                            </div>
                                        </>
                                    ) : (
                                        <span className="text-xs font-semibold text-primary tabular-nums">
                                            {barber.appointmentsCount} wizyt
                                        </span>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="mt-4 pt-3 border-t border-surface-container-high/60 flex flex-wrap items-center gap-2">
                <Link
                    href="/admin/staff"
                    className="px-3.5 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest border border-surface-container-high text-xs font-bold text-on-surface flex items-center gap-1.5 transition-colors shadow-xs"
                >
                    <Calendar className="w-3.5 h-3.5 text-primary" />
                    <span>Grafiki & Zmiany</span>
                </Link>
                <Link
                    href="/admin/staff/roles"
                    className="px-3.5 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest border border-surface-container-high text-xs font-bold text-on-surface flex items-center gap-1.5 transition-colors shadow-xs"
                >
                    <Users className="w-3.5 h-3.5 text-primary" />
                    <span>Zespół i Role</span>
                </Link>
            </div>
        </Card>
    );
}
