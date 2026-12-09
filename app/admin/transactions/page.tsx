import { getAdminTransactions } from "./actions";
import TransactionsClient from "./TransactionsClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Rejestr Transakcji",
    description: "Wpłaty i zwroty salonu.",
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/** /admin/transactions – paginacja i zakres dat po stronie serwera (parametry w URL). */
export default async function AdminTransactionsPage({ searchParams }: { searchParams: SP }) {
    await requirePagePermission("VIEW_FINANCES", "/admin/transactions");
    const sp = await searchParams;
    const ledger = await getAdminTransactions({
        preset: one(sp.preset),
        from: one(sp.from),
        to: one(sp.to),
        type: one(sp.type),
        method: one(sp.method),
        search: one(sp.search),
        page: Number(one(sp.page) ?? 1) || 1,
        pageSize: Number(one(sp.pageSize) ?? 25) || 25,
    });
    return <TransactionsClient key={`${ledger.range.fromKey}-${ledger.range.toKey}`} ledger={ledger} />;
}
