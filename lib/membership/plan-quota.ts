export interface PlanQuota {
    fullServicesCount: number;
    refreshServicesCount: number;
}

interface QuotaRow {
    serviceId: string | null;
    fullServicesCount: number;
    refreshServicesCount: number;
}

/**
 * Limit ogólny pakietu (wiersz bez serviceId, a w jego braku pierwszy).
 * Brak wiersza oznacza brak darmowych wizyt.
 */
export function resolvePlanQuota(plan: { benefitQuotas?: QuotaRow[] | null }): PlanQuota {
    const rows = plan.benefitQuotas ?? [];
    const row = rows.find((q) => !q.serviceId) ?? rows[0];
    if (row) {
        return {
            fullServicesCount: row.fullServicesCount,
            refreshServicesCount: row.refreshServicesCount,
        };
    }
    return { fullServicesCount: 0, refreshServicesCount: 0 };
}
