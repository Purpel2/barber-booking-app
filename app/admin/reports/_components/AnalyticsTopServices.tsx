"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, Modal } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import { Scissors } from "lucide-react";
import type { SalonAnalytics } from "@/lib/admin/salon-analytics";

interface AnalyticsTopServicesProps {
    data: Pick<SalonAnalytics, "topServices" | "canViewFinances" | "period">;
}

/** Ranking usług dla okresu. */
export function AnalyticsTopServices({ data }: AnalyticsTopServicesProps) {
    const { topServices, canViewFinances } = data;
    const [isModalOpen, setIsModalOpen] = useState(false);

    return (
        <>
            <Card variant="default" padding="lg" className="flex flex-col justify-between">
                <div>
                    <div className="flex items-center justify-between pb-4 border-b border-surface-container-high/60 mb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                                <Scissors className="w-4 h-4 text-primary" />
                            </div>
                            <h2 className="text-xs font-headline font-bold uppercase tracking-wider text-on-surface">
                                Najpopularniejsze Usługi
                            </h2>
                        </div>
                        {topServices.length > 5 && (
                            <button
                                type="button"
                                onClick={() => setIsModalOpen(true)}
                                className="min-h-11 px-2 rounded-xl text-xs text-primary hover:underline font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                Pełna lista ({topServices.length})
                            </button>
                        )}
                    </div>

                    {topServices.length === 0 ? (
                        <p className="text-xs text-on-surface-variant py-8 text-center">
                            Brak zrealizowanych usług w wybranym okresie.
                        </p>
                    ) : (
                        <div className="flex flex-col gap-2.5">
                            {topServices.slice(0, 5).map((service, index) => (
                                <div
                                    key={service.name}
                                    className="flex items-center justify-between p-3 rounded-xl bg-surface-container-high/50 border border-surface-container-high hover:border-primary/30 transition-colors"
                                >
                                    <div className="flex items-center gap-3">
                                        <span className="w-6 h-6 rounded-lg bg-primary/20 text-primary font-black text-xs flex items-center justify-center tabular-nums">
                                            {index + 1}
                                        </span>
                                        <div>
                                            <div className="text-xs font-bold text-on-surface">
                                                {service.name}
                                            </div>
                                            <div className="text-xs text-on-surface-variant">
                                                {service.count} wykonanych wizyt
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-xs font-bold text-on-surface tabular-nums">
                                        {canViewFinances
                                            ? formatPLN(service.revenue)
                                            : `${service.count} wizyt`}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="mt-4 pt-3 border-t border-surface-container-high/60 flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant">Katalog oferty salonu</span>
                    <Link
                        href="/admin/services"
                        className="text-primary font-bold hover:underline"
                    >
                        Zarządzaj usługami
                    </Link>
                </div>
            </Card>

            <Modal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title="Pełny Ranking Usług Salonu"
                description={`Statystyka wizyt i wygenerowanego obrotu dla okresu: ${data.period.label}`}
                size="lg"
            >
                <div className="space-y-4">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-surface-container-high/60 text-xs font-bold uppercase tracking-wider text-on-surface-variant pb-2">
                                    <th className="py-2.5 px-3">#</th>
                                    <th className="py-2.5 px-3">Nazwa Usługi</th>
                                    <th className="py-2.5 px-3 text-center">Liczba Wizyt</th>
                                    <th className="py-2.5 px-3 text-right">
                                        {canViewFinances ? "Obrót Łączny" : "Udział"}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-surface-container-high/30 text-xs">
                                {topServices.map((service, index) => (
                                    <tr
                                        key={service.name}
                                        className="hover:bg-surface-container-high/40 transition-colors"
                                    >
                                        <td className="py-3 px-3 tabular-nums font-bold text-on-surface-variant">
                                            {index + 1}
                                        </td>
                                        <td className="py-3 px-3 font-bold text-on-surface">
                                            {service.name}
                                        </td>
                                        <td className="py-3 px-3 text-center tabular-nums text-on-surface">
                                            {service.count}
                                        </td>
                                        <td className="py-3 px-3 text-right font-black font-headline text-primary tabular-nums">
                                            {canViewFinances
                                                ? formatPLN(service.revenue)
                                                : `${service.count} wizyt`}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="pt-3 border-t border-surface-container-high/60 flex items-center justify-between">
                        <span className="text-xs text-on-surface-variant">
                            Łącznie sklasyfikowano {topServices.length} pozycji
                        </span>
                        <Link
                            href="/admin/services"
                            onClick={() => setIsModalOpen(false)}
                            className="inline-flex px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold transition-colors shadow-md min-h-11 items-center justify-center"
                        >
                            Przejdź do Katalogu
                        </Link>
                    </div>
                </div>
            </Modal>
        </>
    );
}
