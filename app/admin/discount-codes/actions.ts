"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { countActiveRedemptions } from "@/lib/discount-codes/server";
import {
    generateDiscountCode,
    normalizeDiscountCode,
    validateDiscountCodeInput,
    type DiscountCodeKindValue,
    type DiscountCodeType,
} from "@/lib/discount-codes/core";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { transactionalEmailHtml } from "@/lib/notifications/email-layout";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { deliveryStatusOf } from "@/lib/notifications/dispatch-status";
import { discountCodeEmailContent } from "@/lib/discount-codes/email";

const PERMISSION = "MANAGE_SERVICES" as const;

export interface AdminDiscountCode {
    id: string;
    code: string;
    kind: DiscountCodeKindValue;
    userId: string | null;
    userName: string | null;
    discountType: DiscountCodeType;
    value: number;
    maxUses: number | null;
    perUserLimit: number;
    usedCount: number;
    validFrom: string | null;
    validUntil: string | null;
    isActive: boolean;
    description: string | null;
    createdAt: string;
}

export interface DiscountCodeFormInput {
    code?: string;
    prefix?: string;
    kind: DiscountCodeKindValue;
    userId?: string | null;
    discountType: DiscountCodeType;
    value: number;
    maxUses?: number | null;
    perUserLimit?: number;
    validFrom?: string | null;
    validUntil?: string | null;
    description?: string | null;
}

const dayStart = (d?: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? parseWarsawTimeToUTC(d, "00:00") : null);
const dayEnd = (d?: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(parseWarsawTimeToUTC(d, "23:59").getTime() + 59_999) : null);

type Row = Prisma.DiscountCodeGetPayload<{ include: { user: { select: { fullName: true } } } }>;
const toItem = (r: Row, used: number): AdminDiscountCode => ({
    id: r.id,
    code: r.code,
    kind: r.kind,
    userId: r.userId,
    userName: r.user?.fullName ?? null,
    discountType: r.discountType,
    value: Number(r.value),
    maxUses: r.maxUses,
    perUserLimit: r.perUserLimit,
    usedCount: used,
    validFrom: r.validFrom?.toISOString() ?? null,
    validUntil: r.validUntil?.toISOString() ?? null,
    isActive: r.isActive,
    description: r.description,
    createdAt: r.createdAt.toISOString(),
});

/** Lista kodów rabatowych z liczbą użyć (opcjonalnie tylko kody przypisane do klienta). */
export async function getDiscountCodesAction(filter?: { userId?: string }): Promise<AdminDiscountCode[]> {
    await assertPermission(PERMISSION);
    const rows = await prisma.discountCode.findMany({
        where: filter?.userId ? { userId: filter.userId } : undefined,
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 500,
    });
    const used = await countActiveRedemptions(rows.map((r) => r.id));
    return rows.map((r) => toItem(r, used.get(r.id) ?? 0));
}

async function createWithUniqueCode(
    data: Omit<Prisma.DiscountCodeUncheckedCreateInput, "code">,
    explicit: string | null,
    prefix: string
): Promise<Row> {
    for (let attempt = 0; attempt < 6; attempt++) {
        const code = explicit ?? generateDiscountCode(prefix);
        try {
            return await prisma.discountCode.create({ data: { ...data, code }, include: { user: { select: { fullName: true } } } });
        } catch (err) {
            const unique = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
            if (!unique) throw err;
            if (explicit) throw new Error("Taki kod już istnieje. Wpisz inny albo wygeneruj losowy.");
        }
    }
    throw new Error("Nie udało się wygenerować unikalnego kodu. Spróbuj ponownie.");
}

/** Tworzy kod rabatowy: ogólny albo osobisty dla klienta, z kodem podanym ręcznie lub wygenerowanym. */
export async function createDiscountCodeAction(input: DiscountCodeFormInput): Promise<{ data?: AdminDiscountCode; error?: string }> {
    const admin = await assertPermission(PERMISSION);
    const explicit = input.code?.trim() ? normalizeDiscountCode(input.code) : null;
    const prefix = input.prefix?.trim() ?? "";
    const validFrom = dayStart(input.validFrom);
    const validUntil = dayEnd(input.validUntil);
    const kind = input.kind === "PERSONAL" ? "PERSONAL" : "GENERAL";
    const userId = kind === "PERSONAL" ? input.userId ?? null : null;
    const maxUses = kind === "PERSONAL" ? input.maxUses ?? 1 : input.maxUses ?? null;
    const perUserLimit = input.perUserLimit ?? 1;
    const value = Math.round(Number(input.value) * 100) / 100;

    const err = validateDiscountCodeInput({
        code: explicit ?? generateDiscountCode(prefix),
        discountType: input.discountType,
        value,
        maxUses,
        perUserLimit,
        validFrom,
        validUntil,
        kind,
        userId,
    });
    if (err) return { error: err };
    if (validUntil && validUntil < new Date()) return { error: "Data końca jest w przeszłości." };
    if (userId) {
        const owner = await prisma.user.findUnique({ where: { id: userId }, select: { isGuest: true, isArchived: true } });
        if (!owner || owner.isArchived) return { error: "Nie znaleziono klienta." };
        if (owner.isGuest) return { error: "Klient bez konta nie zarezerwuje online — kod dedykowany wymaga konta klienta." };
    }

    try {
        const row = await createWithUniqueCode(
            {
                kind,
                userId,
                discountType: input.discountType,
                value,
                maxUses,
                perUserLimit,
                validFrom,
                validUntil,
                description: input.description?.trim().slice(0, 200) || null,
                createdById: admin.id,
            },
            explicit,
            prefix
        );
        await recordAuditLog({
            userId: admin.id,
            action: "DISCOUNT_CODE_CREATED",
            entity: "DiscountCode",
            entityId: row.id,
            newValues: { code: row.code, kind, userId, discountType: input.discountType, value, maxUses, perUserLimit, validFrom, validUntil },
            reason: row.description ?? undefined,
        });
        revalidatePath("/admin/discount-codes");
        return { data: toItem(row, 0) };
    } catch (e) {
        return { error: e instanceof Error ? e.message : "Nie udało się zapisać kodu." };
    }
}

/** Szybki kod dedykowany z karty klienta: jednorazowy, ważny N dni. */
export async function createPersonalCodeForClientAction(input: {
    userId: string;
    discountType: DiscountCodeType;
    value: number;
    validDays: number;
    description?: string;
}): Promise<{ data?: AdminDiscountCode; error?: string }> {
    const days = Math.min(365, Math.max(1, Math.round(input.validDays)));
    const until = new Date(Date.now() + days * 86_400_000);
    const untilKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(until);
    return createDiscountCodeAction({
        kind: "PERSONAL",
        userId: input.userId,
        discountType: input.discountType,
        value: input.value,
        maxUses: 1,
        perUserLimit: 1,
        validUntil: untilKey,
        description: input.description,
    });
}

/** Włącza albo wyłącza kod rabatowy. */
export async function setDiscountCodeActiveAction(id: string, isActive: boolean): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission(PERMISSION);
    const row = await prisma.discountCode.update({ where: { id }, data: { isActive }, select: { code: true } }).catch(() => null);
    if (!row) return { error: "Nie znaleziono kodu." };
    await recordAuditLog({ userId: admin.id, action: isActive ? "DISCOUNT_CODE_ACTIVATED" : "DISCOUNT_CODE_DEACTIVATED", entity: "DiscountCode", entityId: id, newValues: { code: row.code, isActive } });
    revalidatePath("/admin/discount-codes");
    return { success: true };
}

/** Usunięcie tylko kodu bez użyć — użyty kod zostaje w historii (można go wyłączyć). */
export async function deleteDiscountCodeAction(id: string): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission(PERMISSION);
    const row = await prisma.discountCode.findUnique({ where: { id }, select: { code: true, _count: { select: { redemptions: true } } } });
    if (!row) return { error: "Nie znaleziono kodu." };
    if (row._count.redemptions > 0) return { error: "Kod był już użyty — wyłącz go zamiast usuwać (historia wizyt zostaje)." };
    await prisma.discountCode.delete({ where: { id } });
    await recordAuditLog({ userId: admin.id, action: "DISCOUNT_CODE_DELETED", entity: "DiscountCode", entityId: id, oldValues: { code: row.code } });
    revalidatePath("/admin/discount-codes");
    return { success: true };
}

/** Wyszukiwarka klienta do kodu dedykowanego (tylko konta, bez gości). */
export async function searchCodeOwnersAction(query: string): Promise<{ id: string; fullName: string; email: string | null }[]> {
    await assertPermission(PERMISSION);
    const q = query.trim();
    if (q.length < 3) return [];
    const digits = q.replace(/\D/g, "");
    return prisma.user.findMany({
        where: {
            isArchived: false,
            isGuest: false,
            OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
                ...(digits.length >= 3 ? [{ phoneBody: { contains: digits } }] : []),
            ],
        },
        select: { id: true, fullName: true, email: true },
        take: 8,
        orderBy: { fullName: "asc" },
    });
}

/**
 * Wysyłka kodu dedykowanego e-mailem (szablon transakcyjny: kod, wartość, ważność, link do rezerwacji)
 * + powiadomienie w aplikacji. Wiadomość serwisowa 1:1 — blokowana po rezygnacji klienta z komunikacji (opt-out).
 */
export async function sendDiscountCodeEmailAction(codeId: string): Promise<{ success?: boolean; error?: string; sentTo?: string }> {
    const admin = await assertPermission(PERMISSION);
    const code = await prisma.discountCode.findUnique({
        where: { id: codeId },
        include: { user: { select: { id: true, firstName: true, email: true, isArchived: true, marketingOptOutAt: true } } },
    });
    if (!code || code.kind !== "PERSONAL" || !code.user) return { error: "E-mailem wysyłamy tylko kody dedykowane klientowi." };
    const user = code.user;
    if (user.isArchived) return { error: "Konto klienta jest zarchiwizowane." };
    if (!user.email) return { error: "Klient nie ma adresu e-mail." };
    if (user.marketingOptOutAt) return { error: "Klient zrezygnował z wiadomości e-mail — przekaż kod telefonicznie." };
    if (!code.isActive || (code.validUntil && code.validUntil < new Date())) return { error: "Kod jest nieaktywny lub wygasł." };

    const salon = await getPublicSalonProfile().catch(() => null);
    const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const content = discountCodeEmailContent({
        firstName: user.firstName,
        code: code.code,
        discountType: code.discountType,
        value: Number(code.value),
        validUntil: code.validUntil,
        salonName: salon?.name ?? "Fresh Cut Barbershop",
    });
    const res = await sendEmail({
        to: user.email,
        subject: content.subject,
        replyTo: salon?.email || undefined,
        text: `${content.intro}\n\n${content.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nZarezerwuj: ${origin}/reservations`,
        html: transactionalEmailHtml({ heading: content.heading, intro: content.intro, rows: content.rows, cta: { label: "Zarezerwuj wizytę", url: `${origin}/reservations` }, salon }),
    });
    await prisma.notification.create({
        data: { userId: user.id, title: content.heading, message: `${content.intro} Kod: ${code.code}.`, type: "ANNOUNCEMENT", linkUrl: "/reservations" },
    });
    await prisma.notificationDeliveryLog.create({
        data: { userId: user.id, channel: "EMAIL", recipient: user.email, status: deliveryStatusOf(res), error: res.error, providerMessageId: res.messageId, metadata: { kind: "DISCOUNT_CODE", codeId: code.id, by: admin.id } },
    });
    await recordAuditLog({ userId: admin.id, action: "DISCOUNT_CODE_SENT", entity: "DiscountCode", entityId: code.id, newValues: { code: code.code, userId: user.id, email: res.success } });
    if (!res.success) return { error: "Kod zapisany w powiadomieniach klienta, ale e-mail nie dotarł — sprawdź log doręczeń." };
    return { success: true, sentTo: user.email };
}
