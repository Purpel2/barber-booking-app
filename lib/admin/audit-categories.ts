export interface AuditCategoryDef {
    id: AuditCategoryId;
    label: string;
    exact: string[];
    prefixes: string[];
}

export type AuditCategoryId = "SECURITY" | "APPOINTMENTS" | "CLIENTS" | "FINANCE" | "STAFF" | "COMMUNICATION" | "CONTENT" | "SETTINGS" | "OTHER";

export const AUDIT_CATEGORIES: AuditCategoryDef[] = [
    { id: "SECURITY", label: "Bezpieczeństwo i dostęp", exact: ["DATA_EXPORTED", "USER_ACCESS_UPDATED", "USER_ACCOUNT_TYPE_CHANGED"], prefixes: [] },
    {
        id: "APPOINTMENTS",
        label: "Wizyty",
        exact: ["CANCEL_AND_REFUND", "REASSIGN", "KEEP_AS_IS", "CREATE_TIME_SLOT_BLOCK", "DELETE_TIME_SLOT_BLOCK"],
        prefixes: ["APPOINTMENT_", "RESERVATION_", "NO_SHOW_", "VIP_BENEFIT_"],
    },
    { id: "CLIENTS", label: "Klienci", exact: ["USER_MERGE", "UPDATE_CLIENT_PREFERENCES"], prefixes: ["CLIENT_", "GDPR_", "ABUSE_", "MARKETING_CONSENT_"] },
    { id: "FINANCE", label: "Finanse i kasa", exact: [], prefixes: ["CASH_", "TRANSACTION_", "COMMISSION_", "POS_", "MEMBERSHIP_"] },
    { id: "STAFF", label: "Personel i grafik", exact: [], prefixes: ["BARBER_", "SCHEDULE_", "TIME_OFF_", "STAFF_"] },
    { id: "COMMUNICATION", label: "Komunikacja", exact: [], prefixes: ["BROADCAST_", "CAMPAIGN_", "CONTACT_INQUIRY_", "SEGMENT_", "REVIEW_PROMPT_"] },
    { id: "CONTENT", label: "Oferta i treści", exact: ["UPDATE_SERVICE"], prefixes: ["FAQ_", "REVIEW_", "PORTFOLIO_", "PROMOTION_", "SERVICE_", "PRODUCT_", "INVENTORY_"] },
    { id: "SETTINGS", label: "Ustawienia salonu", exact: [], prefixes: ["SALON_SETTINGS_", "OPENING_HOURS_"] },
];

export const AUDIT_CATEGORY_LABEL: Record<AuditCategoryId, string> = {
    ...(Object.fromEntries(AUDIT_CATEGORIES.map((c) => [c.id, c.label])) as Record<Exclude<AuditCategoryId, "OTHER">, string>),
    OTHER: "Inne",
};

const matches = (c: AuditCategoryDef, action: string) => c.exact.includes(action) || c.prefixes.some((p) => action.startsWith(p));

/** Kategoria dziennika zdarzeń dla akcji (OTHER, gdy nie pasuje do żadnej). */
export function auditCategoryOf(action: string): AuditCategoryId {
    return AUDIT_CATEGORIES.find((c) => matches(c, action))?.id ?? "OTHER";
}

/** Czy wartość jest identyfikatorem kategorii dziennika zdarzeń. */
export function isAuditCategoryId(v: unknown): v is AuditCategoryId {
    return typeof v === "string" && (v === "OTHER" || AUDIT_CATEGORIES.some((c) => c.id === v));
}

type ActionCond = { action: string } | { action: { startsWith: string } };
const condsOf = (c: AuditCategoryDef): ActionCond[] => [...c.exact.map((a) => ({ action: a })), ...c.prefixes.map((p) => ({ action: { startsWith: p } }))];

/** Warunek Prisma (AuditLogWhereInput) dla kategorii — spójny z `auditCategoryOf`. */
export function auditCategoryWhere(id: AuditCategoryId): { AND: ({ OR: ActionCond[] } | { NOT: { OR: ActionCond[] } })[] } {
    const idx = AUDIT_CATEGORIES.findIndex((c) => c.id === id);
    const earlier = idx === -1 ? AUDIT_CATEGORIES : AUDIT_CATEGORIES.slice(0, idx);
    const and: ({ OR: ActionCond[] } | { NOT: { OR: ActionCond[] } })[] = [];
    if (idx !== -1) and.push({ OR: condsOf(AUDIT_CATEGORIES[idx]) });
    const excluded = earlier.flatMap(condsOf);
    if (excluded.length) and.push({ NOT: { OR: excluded } });
    return { AND: and };
}
