import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { toWarsawDayKey, withAdvisoryLock } from "@/lib/db/locks";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { roundMoney } from "@/lib/finance/ledger";
import { tipsByBarber, type BarberTips } from "@/lib/finance/tips";
import { notifyFinanceStaff } from "@/lib/finance/staff-alerts";

export const DEFAULT_OPENING_CASH = 200;

const CASH_DRAWER_LOCK_KEY = "cash-drawer:main";

type Db = Prisma.TransactionClient;

export interface CashShiftWindow {
    lastClose: {
        id: string;
        closedAt: Date;
        openingCash: number;
        actualCash: number;
        difference: number;
        notes: string | null;
        closedByName: string;
    } | null;
    shiftStartedAt: Date;
    openingCash: number;
}

export interface CashShiftSnapshot extends CashShiftWindow {
    cashCollected: number;
    cashPaymentsCount: number;
    expectedCash: number;
}

/**
 * Okno bieżącej zmiany: od ostatniego zamknięcia (lub od północy Europe/Warsaw, gdy brak zamknięć).
 */
export async function getCashShiftWindow(db: Db = prisma): Promise<CashShiftWindow> {
    const lastClose = await db.cashShiftClose.findFirst({
        orderBy: { closedAt: "desc" },
        include: { closedByUser: { select: { fullName: true, email: true } } },
    });

    const shiftStartedAt = lastClose
        ? lastClose.closedAt
        : parseWarsawTimeToUTC(toWarsawDayKey(new Date()), "00:00");

    return {
        lastClose: lastClose
            ? {
                  id: lastClose.id,
                  closedAt: lastClose.closedAt,
                  openingCash: Number(lastClose.openingCash),
                  actualCash: Number(lastClose.actualCash),
                  difference: Number(lastClose.difference),
                  notes: lastClose.notes ?? null,
                  closedByName: lastClose.closedByUser?.fullName || lastClose.closedByUser?.email || "Manager",
              }
            : null,
        shiftStartedAt,
        openingCash: lastClose ? Number(lastClose.actualCash) : DEFAULT_OPENING_CASH,
    };
}

/**
 * Stan kasetki: gotówka początkowa + suma linii płatności CASH (wpłaty dodatnie, zwroty ujemne)
 * z transakcji ON_SITE zarejestrowanych w bieżącej zmianie.
 */
export async function getCashShiftSnapshot(db: Db = prisma): Promise<CashShiftSnapshot> {
    const window = await getCashShiftWindow(db);

    const cashLines = await db.transactionPayment.findMany({
        where: {
            method: "CASH",
            transaction: {
                paymentMethod: "ON_SITE",
                createdAt: { gt: window.shiftStartedAt },
            },
        },
        select: { amount: true },
    });

    const cashCollected = roundMoney(cashLines.reduce((acc, l) => acc + Number(l.amount), 0));

    return {
        ...window,
        cashCollected,
        cashPaymentsCount: cashLines.length,
        expectedCash: roundMoney(window.openingCash + cashCollected),
    };
}

/**
 * Napiwki bieżącej zmiany z podziałem na barberów (łącznie i gotówką).
 * Gotówkowa część napiwku jest w kasetce, ale należy do barbera: recepcja widzi, ile komu wypłacić przy zamknięciu zmiany.
 */
export async function getShiftTipsByBarber(since: Date, db: Db = prisma): Promise<BarberTips[]> {
    const rows = await db.transaction.findMany({
        where: {
            paymentMethod: "ON_SITE",
            createdAt: { gt: since },
            OR: [{ type: "TIP" }, { tipAmount: { gt: 0 } }],
        },
        select: {
            barberId: true,
            type: true,
            totalAmount: true,
            tipAmount: true,
            paymentType: true,
            paymentMethod: true,
            barber: { select: { name: true } },
            payments: { select: { method: true, amount: true } },
        },
    });
    return tipsByBarber(
        rows.map((r) => ({
            barberId: r.barberId,
            barberName: r.barber?.name ?? null,
            type: r.type,
            totalAmount: Number(r.totalAmount),
            tipAmount: Number(r.tipAmount),
            payments: r.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
            paymentType: r.paymentType,
            paymentMethod: r.paymentMethod,
        }))
    );
}

/**
 * Czy transakcja należy do zamkniętej (rozliczonej) zmiany? Takich wpisów nie wolno modyfikować.
 */
export async function isInClosedShift(db: Db, transactionCreatedAt: Date): Promise<boolean> {
    const lastClose = await db.cashShiftClose.findFirst({
        orderBy: { closedAt: "desc" },
        select: { closedAt: true },
    });
    return Boolean(lastClose && transactionCreatedAt <= lastClose.closedAt);
}

export interface CloseCashShiftParams {
    closedByUserId: string;
    countedCash: number;
    openingCashOverride?: number;
    notes?: string;
    source: "FRONT_DESK" | "REPORTS";
}

export interface CloseCashShiftResult {
    closeId: string;
    openingCash: number;
    expectedCash: number;
    actualCash: number;
    difference: number;
    cashCollected: number;
    cashPaymentsCount: number;
    closedAt: string;
}

/**
 * Zamyka zmianę kasową. Serializowane blokadą doradczą – dwa równoległe zamknięcia nie mogą
 * policzyć tych samych wpłat ani nadpisać sobie okna zmiany.
 */
export async function closeCashShift(params: CloseCashShiftParams): Promise<CloseCashShiftResult> {
    const actualCash = roundMoney(params.countedCash);
    if (!Number.isFinite(actualCash) || actualCash < 0) {
        throw new Error("Policzona gotówka musi być kwotą nieujemną.");
    }
    if (params.openingCashOverride !== undefined && (!Number.isFinite(params.openingCashOverride) || params.openingCashOverride < 0)) {
        throw new Error("Gotówka początkowa nie może być ujemna.");
    }

    return withAdvisoryLock(CASH_DRAWER_LOCK_KEY, async (tx) => {
        const snapshot = await getCashShiftSnapshot(tx);
        const openingCash = roundMoney(params.openingCashOverride ?? snapshot.openingCash);
        const expectedCash = roundMoney(openingCash + snapshot.cashCollected);
        const difference = roundMoney(actualCash - expectedCash);

        const record = await tx.cashShiftClose.create({
            data: {
                closedByUserId: params.closedByUserId,
                openingCash,
                expectedCash,
                actualCash,
                difference,
                notes: params.notes?.trim() || null,
            },
        });

        await recordAuditLog({
            tx,
            userId: params.closedByUserId,
            action: "CASH_SHIFT_CLOSED",
            entity: "CashShiftClose",
            entityId: record.id,
            newValues: {
                source: params.source,
                shiftStartedAt: snapshot.shiftStartedAt.toISOString(),
                openingCash,
                expectedCash,
                actualCash,
                difference,
                cashCollected: snapshot.cashCollected,
                cashPaymentsCount: snapshot.cashPaymentsCount,
                notes: params.notes ?? null,
            },
        });

        return {
            closeId: record.id,
            openingCash,
            expectedCash,
            actualCash,
            difference,
            cashCollected: snapshot.cashCollected,
            cashPaymentsCount: snapshot.cashPaymentsCount,
            closedAt: record.closedAt.toISOString(),
        };
    });
}

export const UNCLOSED_SHIFT_TITLE = "Niezamknięta zmiana kasowa";

/**
 * Alert z crona dla personelu finansowego: zmiana kasowa obejmuje transakcje z poprzednich dni, czyli nie została zamknięta.
 * Wysyłany najwyżej raz dziennie.
 * @param now - Bieżący czas.
 * @returns Czy wysłano alert.
 */
export async function alertUnclosedCashShift(now: Date = new Date()): Promise<boolean> {
    const todayStart = parseWarsawTimeToUTC(toWarsawDayKey(now), "00:00");
    const { shiftStartedAt } = await getCashShiftWindow();
    const oldest = await prisma.transaction.findFirst({
        where: { createdAt: { gte: shiftStartedAt, lt: todayStart } },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
    });
    if (!oldest) return false;
    const already = await prisma.notification.findFirst({ where: { title: UNCLOSED_SHIFT_TITLE, createdAt: { gte: todayStart } }, select: { id: true } });
    if (already) return false;
    const since = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "long" }).format(oldest.createdAt);
    await notifyFinanceStaff(prisma, {
        title: UNCLOSED_SHIFT_TITLE,
        message: `Od ${since} są transakcje bez zamknięcia zmiany kasowej. Zamknij zmianę w Kalendarzu (Kasa), żeby rozliczyć gotówkę.`,
        linkUrl: "/admin/calendar",
    });
    return true;
}
