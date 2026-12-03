import { prisma } from "@/lib/prisma";
import { rememberAbuseHistory } from "@/lib/clients/abuse-ledger";
import { Prisma } from "@prisma/client";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { CUT_FORMULA_FIELDS, CUT_FORMULA_LABELS, type CutFormulaField } from "@/lib/clients/cut-profile";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";

const escHtml = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface ClientGdprDataPackage {
    exportMetadata: {
        generatedAt: string;
        salonName: string;
        salonAddress: string;
        dpoContact: string;
        legalBasis: string;
        statement: string;
    };
    profile: {
        id: string;
        fullName: string;
        firstName: string;
        lastName: string;
        email: string | null;
        phone: string;
        role: string;
        avatarUrl: string | null;
        isGuest: boolean;
        isVip: boolean;
        noShowCount: number;
        createdAt: string;
        updatedAt: string;
    };
    crmData: {
        tags: string[];
        preferences: {
            favoriteDrink?: string;
            hairStyle?: string;
            allergies?: string;
            notes?: string;
        } | null;
        technicalNotes: string | null;
        restrictions: Array<{
            barberName: string;
            reason: string | null;
            createdAt: string;
        }>;
    };
    reservations: Array<{
        id: string;
        startTime: string;
        endTime: string;
        status: string;
        totalPrice: number;
        paymentMethod: string;
        paymentStatus: string;
        barberName: string;
        services: Array<{ name: string; price: number; duration: number }>;
        internalNotes: string | null;
    }>;
    transactions: Array<{
        id: string;
        number: string;
        totalAmount: number;
        paymentMethod: string;
        paymentType: string | null;
        type: string;
        createdAt: string;
    }>;
    subscriptions: Array<{
        id: string;
        planName: string;
        status: string;
        startDate: string;
        expiresAt: string;
    }>;
    reviews: Array<{
        id: string;
        barberName: string;
        rating: number;
        comment: string | null;
        createdAt: string;
    }>;
    notifications: Array<{
        id: string;
        title: string;
        message: string;
        type: string;
        createdAt: string;
    }>;
    cutProfile: ({ [K in CutFormulaField]: string | null } & { updatedAt: string; updatedByName: string | null }) | null;
}

/**
 * Pobiera kompletny zbiór danych osobowych i powiązanych rekordów klienta (Art. 15 i 20 RODO).
 */
export async function fetchClientGdprDataPackage(userId: string): Promise<ClientGdprDataPackage | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            restrictions: {
                include: { barber: { select: { name: true } } },
            },
            subscriptions: {
                include: { plan: { select: { name: true } } },
                orderBy: { createdAt: "desc" },
            },
            reservations: {
                include: {
                    barber: { select: { name: true } },
                    services: {
                        include: { service: { select: { name: true } } },
                    },
                },
                orderBy: { startTime: "desc" },
            },
            transactions: {
                orderBy: { createdAt: "desc" },
            },
            reviews: {
                include: { barber: { select: { name: true } } },
                orderBy: { createdAt: "desc" },
            },
            notifications: {
                orderBy: { createdAt: "desc" },
                take: 100,
            },
            cutProfile: { include: { updatedBy: { select: { fullName: true } } } },
        },
    });

    if (!user) return null;

    const salon = await getPublicSalonProfile().catch(() => null);
    const isVip = (user.subscriptions || []).some(
        (s) => s.status === "ACTIVE" && new Date(s.expiresAt) > new Date()
    );

    return {
        exportMetadata: {
            generatedAt: new Date().toISOString(),
            salonName: salon?.name ?? "Fresh Cut Barbershop",
            salonAddress: salon ? `${salon.addressStreet}, ${salon.addressPostalCode} ${salon.addressCity}` : "—",
            dpoContact: salon?.email ?? "—",
            legalBasis: "Art. 15 i 20 Rozporządzenia Parlamentu Europejskiego i Rady (UE) 2016/679 (RODO)",
            statement:
                "Poniższe zestawienie stanowi oficjalną kopię danych osobowych przetwarzanych w systemie rezerwacji salonu Fresh Cut.",
        },
        profile: {
            id: user.id,
            fullName: user.fullName || `${user.firstName} ${user.lastName}`,
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            phone: `${user.phonePrefix || "+48"} ${user.phoneBody || ""}`.trim(),
            role: user.role,
            avatarUrl: user.avatarUrl,
            isGuest: user.isGuest,
            isVip,
            noShowCount: user.noShowCount,
            createdAt: user.createdAt ? user.createdAt.toISOString() : new Date().toISOString(),
            updatedAt: user.updatedAt ? user.updatedAt.toISOString() : (user.createdAt ? user.createdAt.toISOString() : new Date().toISOString()),
        },
        crmData: {
            tags: user.tags || [],
            preferences: (user.preferences as Record<string, unknown> | null) || null,
            technicalNotes: user.technicalNotes,
            restrictions: (user.restrictions || []).map((r) => ({
                barberName: r.barber?.name || "Fryzjer",
                reason: r.reason,
                createdAt: r.createdAt.toISOString(),
            })),
        },
        reservations: (user.reservations || []).map((r) => ({
            id: r.id,
            startTime: r.startTime ? r.startTime.toISOString() : "",
            endTime: r.endTime ? r.endTime.toISOString() : "",
            status: r.status,
            totalPrice: Number(r.totalPrice || 0),
            paymentMethod: r.paymentMethod,
            paymentStatus: r.paymentStatus,
            barberName: r.barber?.name || "Fryzjer",
            services: (r.services || []).map((s) => ({
                name: s.service?.name || "Usługa",
                price: Number(s.priceAtBooking || 0),
                duration: s.duration,
            })),
            internalNotes: r.internalNotes,
        })),
        transactions: (user.transactions || []).map((t) => ({
            id: t.id,
            number: t.number,
            totalAmount: Number(t.totalAmount || 0),
            paymentMethod: t.paymentMethod,
            paymentType: t.paymentType || null,
            type: t.type,
            createdAt: t.createdAt ? t.createdAt.toISOString() : "",
        })),
        subscriptions: (user.subscriptions || []).map((s) => ({
            id: s.id,
            planName: s.plan?.name || "Pakiet VIP",
            status: s.status,
            startDate: s.createdAt ? s.createdAt.toISOString() : "",
            expiresAt: s.expiresAt ? s.expiresAt.toISOString() : "",
        })),
        reviews: (user.reviews || []).map((rev) => ({
            id: rev.id,
            barberName: rev.barber?.name || "Fryzjer",
            rating: rev.rating,
            comment: rev.comment,
            createdAt: rev.createdAt ? rev.createdAt.toISOString() : "",
        })),
        notifications: (user.notifications || []).map((n) => ({
            id: n.id,
            title: n.title,
            message: n.message,
            type: n.type,
            createdAt: n.createdAt ? n.createdAt.toISOString() : "",
        })),
        cutProfile: user.cutProfile
            ? {
                  sides: user.cutProfile.sides,
                  fade: user.cutProfile.fade,
                  top: user.cutProfile.top,
                  beard: user.cutProfile.beard,
                  product: user.cutProfile.product,
                  notes: user.cutProfile.notes,
                  updatedAt: user.cutProfile.updatedAt.toISOString(),
                  updatedByName: user.cutProfile.updatedBy?.fullName ?? null,
              }
            : null,
    };
}

/**
 * Generuje dokument HTML sformatowany do druku i zapisu do pliku PDF.
 */
export function generatePrintableGdprHtml(data: ClientGdprDataPackage): string {
    const esc = (v: unknown) => escHtml(String(v ?? ""));
    return `<!DOCTYPE html>
<html lang="pl">
<head>
    <meta charset="UTF-8">
    <title>Paczka Danych RODO - ${esc(data.profile.fullName)}</title>
    <style>
        @page { size: A4; margin: 15mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1a1a1a; line-height: 1.5; font-size: 11pt; margin: 0; padding: 20px; }
        .header { border-bottom: 2px solid #b8860b; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
        .logo { font-size: 18pt; font-weight: 900; letter-spacing: 1px; color: #b8860b; text-transform: uppercase; }
        .meta { font-size: 9pt; color: #555; text-align: right; }
        h1 { font-size: 16pt; margin: 0 0 4px 0; color: #111; }
        h2 { font-size: 13pt; margin: 18px 0 8px 0; border-bottom: 1px solid #ddd; padding-bottom: 4px; color: #333; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10pt; }
        th, td { border: 1px solid #ddd; padding: 6px 10px; text-align: left; }
        th { background-color: #f7f7f7; font-weight: bold; width: 30%; }
        .tag { display: inline-block; background: #f0f0f0; border: 1px solid #ccc; padding: 2px 6px; border-radius: 4px; font-size: 9pt; margin-right: 4px; }
        .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 8.5pt; font-weight: bold; text-transform: uppercase; }
        .badge-success { background: #d4edda; color: #155724; }
        .badge-info { background: #d1ecf1; color: #0c5460; }
        .footer { font-size: 8.5pt; color: #777; border-top: 1px solid #eee; margin-top: 30px; padding-top: 10px; text-align: center; }
        @media print {
            .no-print { display: none !important; }
            body { padding: 0; }
        }
    </style>
</head>
<body>
    <div class="no-print" style="margin-bottom: 20px; background: #fff3cd; border: 1px solid #ffeeba; padding: 12px 16px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
        <span><strong>Raport danych osobowych RODO</strong> (Gotowy do wydruku lub zapisu jako plik PDF).</span>
        <button onclick="window.print()" style="background: #b8860b; color: white; border: none; padding: 8px 16px; border-radius: 6px; font-weight: bold; cursor: pointer;">
            Drukuj / Zapisz jako PDF
        </button>
    </div>

    <div class="header">
        <div>
            <div class="logo">${esc(data.exportMetadata.salonName)}</div>
            <div style="font-size: 9pt; color: #555;">${esc(data.exportMetadata.salonAddress)} • IOD: ${esc(data.exportMetadata.dpoContact)}</div>
        </div>
        <div class="meta">
            Wygenerowano: ${new Date(data.exportMetadata.generatedAt).toLocaleString("pl-PL")}<br>
            Podstawa prawna: Art. 15 i 20 RODO
        </div>
    </div>

    <h1>Paczka Danych Osobowych Klienta</h1>
    <p style="font-size: 9.5pt; color: #555; margin-top: 0;">${esc(data.exportMetadata.statement)}</p>

    <h2>1. Dane Identyfikacyjne i Profilowe</h2>
    <table>
        <tr><th>Imię i nazwisko</th><td>${esc(data.profile.fullName)}</td></tr>
        <tr><th>Adres e-mail</th><td>${esc(data.profile.email)}</td></tr>
        <tr><th>Numer telefonu</th><td>${esc(data.profile.phone || "Brak")}</td></tr>
        <tr><th>Identyfikator w systemie (ID)</th><td><code>${esc(data.profile.id)}</code></td></tr>
        <tr><th>Status konta</th><td>${data.profile.isVip ? '<span class="badge badge-success">Członek Klubu VIP</span>' : 'Standard'}</td></tr>
        <tr><th>Liczba ostrzeżeń No-Show</th><td>${data.profile.noShowCount}</td></tr>
        <tr><th>Data rejestracji konta</th><td>${new Date(data.profile.createdAt).toLocaleString("pl-PL")}</td></tr>
    </table>

    <h2>2. Preferencje i Profilowanie CRM</h2>
    <table>
        <tr>
            <th>Przypisane tagi</th>
            <td>${data.crmData.tags.length > 0 ? data.crmData.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join("") : "Brak"}</td>
        </tr>
        <tr>
            <th>Ulubiony napój</th>
            <td>${esc(data.crmData.preferences?.favoriteDrink || "Brak wskazań")}</td>
        </tr>
        <tr>
            <th>Styl / Długość cięcia</th>
            <td>${esc(data.crmData.preferences?.hairStyle || "Brak wskazań")}</td>
        </tr>
        <tr>
            <th>Alergie i wrażliwości</th>
            <td>${esc(data.crmData.preferences?.allergies || "Brak zgłoszonych alergii")}</td>
        </tr>
        <tr>
            <th>Wskazówki dla fryzjerów</th>
            <td>${esc(data.crmData.preferences?.notes || data.crmData.technicalNotes || "Brak stałych uwag")}</td>
        </tr>
    </table>

    <h3>Formuła strzyżenia (zapisywana przez barberów)</h3>
    ${
        data.cutProfile
            ? `<table>${CUT_FORMULA_FIELDS.map((f) => `<tr><th>${CUT_FORMULA_LABELS[f]}</th><td>${escHtml(data.cutProfile?.[f] ?? "—")}</td></tr>`).join("")}<tr><th>Ostatnia zmiana</th><td>${new Date(data.cutProfile.updatedAt).toLocaleString("pl-PL")}${data.cutProfile.updatedByName ? ` · ${escHtml(data.cutProfile.updatedByName)}` : ""}</td></tr></table>`
            : "<p>Brak zapisanej formuły.</p>"
    }

    <h2>3. Historia Rezerwacji Wizyt (${data.reservations.length})</h2>
    <table>
        <thead>
            <tr>
                <th style="width: 25%;">Termin</th>
                <th style="width: 20%;">Fryzjer</th>
                <th style="width: 35%;">Usługi</th>
                <th style="width: 10%;">Kwota</th>
                <th style="width: 10%;">Status</th>
            </tr>
        </thead>
        <tbody>
            ${
                data.reservations.length === 0
                    ? '<tr><td colspan="5" style="text-align: center; color: #777;">Brak historii rezerwacji</td></tr>'
                    : data.reservations
                          .map(
                              (r) => `<tr>
                    <td>${new Date(r.startTime).toLocaleString("pl-PL")}</td>
                    <td>${esc(r.barberName)}</td>
                    <td>${esc(r.services.map((s) => s.name).join(", "))}</td>
                    <td>${r.totalPrice.toFixed(2)} zł</td>
                    <td><span class="badge badge-info">${esc(r.status)}</span></td>
                </tr>`
                          )
                          .join("")
            }
        </tbody>
    </table>

    <h2>4. Historia Transakcji Finansowych (${data.transactions.length})</h2>
    <table>
        <thead>
            <tr>
                <th style="width: 25%;">Data</th>
                <th style="width: 30%;">Numer transakcji</th>
                <th style="width: 25%;">Metoda płatności</th>
                <th style="width: 20%;">Wartość</th>
            </tr>
        </thead>
        <tbody>
            ${
                data.transactions.length === 0
                    ? '<tr><td colspan="4" style="text-align: center; color: #777;">Brak historii transakcji</td></tr>'
                    : data.transactions
                          .map(
                              (t) => `<tr>
                    <td>${new Date(t.createdAt).toLocaleString("pl-PL")}</td>
                    <td><code>${esc(t.number)}</code></td>
                    <td>${esc(t.paymentMethod)} (${esc(t.paymentType ?? "płatność dzielona")})</td>
                    <td><strong>${t.totalAmount.toFixed(2)} zł</strong></td>
                </tr>`
                          )
                          .join("")
            }
        </tbody>
    </table>

    <div class="footer">
        Dokument sporządzono w celach realizacji praw podmiotu danych RODO (Art. 15 i 20 Rozporządzenia 2016/679).<br>
        Wszelkie pytania dotyczące ochrony danych prosimy kierować na adres: ${esc(data.exportMetadata.dpoContact)}.
    </div>
</body>
</html>`;
}

/**
 * Procedura ANONIM: Anonimizuje dane osobowe klienta (Art. 17 RODO - Prawo do bycia zapomnianym).
 * Zachowuje integralność fiskalną transakcji i statystyk salonu, zastępując dane osobowe unikalnym pseudonimem.
 */
export async function executeAnonymizeUserAccount(params: {
    userId: string;
    requestedBy: "SELF" | "ADMIN";
    adminUserId?: string;
    reason?: string;
}): Promise<{ success: boolean; error?: string }> {
    const { userId, requestedBy, adminUserId, reason } = params;

    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            reservations: {
                where: {
                    status: { in: ["CONFIRMED", "PENDING_PAYMENT"] },
                    startTime: { gt: new Date() },
                },
            },
        },
    });

    if (!user) {
        return { success: false, error: "Nie znaleziono użytkownika w bazie." };
    }

    if (user.isArchived && user.email?.includes("@gdpr.freshcut.local")) {
        return { success: false, error: "To konto zostało już wcześniej zanonimizowane." };
    }

    try {
        await prisma.$transaction(async (tx) => {
            if (user.reservations && user.reservations.length > 0) {
                await tx.reservation.updateMany({
                    where: {
                        userId,
                        status: { in: ["CONFIRMED", "PENDING_PAYMENT"] },
                        startTime: { gt: new Date() },
                    },
                    data: {
                        status: "CANCELLED",
                        cancellationReason: `Anulowano automatycznie na skutek wniosku o anonimizację konta (RODO) przez: ${requestedBy === "ADMIN" ? (adminUserId || "ADMIN") : "CLIENT_GDPR"}`,
                    },
                });
            }

            await tx.notification.deleteMany({
                where: { userId },
            });

            await tx.contactInquiry.deleteMany({
                where: { OR: [{ userId }, ...(user.email ? [{ email: { equals: user.email, mode: "insensitive" as const } }] : [])] },
            });

            await tx.clientCutProfile.deleteMany({ where: { userId } });

            await tx.clientBarberRestriction.deleteMany({
                where: { userId },
            });

            await rememberAbuseHistory(tx, user);

            const anonymizedEmail = `anonymized_${user.id.slice(-8)}_${Date.now()}@gdpr.freshcut.local`;

            await tx.user.update({
                where: { id: userId },
                data: {
                    firstName: "Klient",
                    lastName: "Zanonimizowany",
                    fullName: "Klient Zanonimizowany (RODO)",
                    email: anonymizedEmail,
                    phonePrefix: "+48",
                    phoneBody: "000000000",
                    avatarUrl: null,
                    technicalNotes: `[DANE ZANONIMIZOWANE ZGODNIE Z ART. 17 RODO DNIA ${new Date().toISOString()}]`,
                    tags: [],
                    preferences: Prisma.DbNull,
                    isBlocked: true,
                    isArchived: true,
                    deletedAt: new Date(),
                },
            });

            await recordAuditLog({
                action: "GDPR_ANONYMIZATION",
                entity: "User",
                entityId: userId,
                reason: reason || "Wniosek klienta o prawo do bycia zapomnianym (RODO Art. 17)",
                newValues: {
                    requestedBy,
                    adminUserId: adminUserId || null,
                    cancelledReservationsCount: user.reservations?.length || 0,
                    anonymizedEmail,
                },
            });
        });

        return { success: true };
    } catch (err: unknown) {
        console.error("Błąd podczas anonimizacji konta RODO:", err);
        return { success: false, error: "Wystąpił błąd podczas procesu anonimizacji." };
    }
}
