import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

/**
 * IP i User-Agent bieżącego żądania. `x-forwarded-for` ustawia proxy Vercel, pierwszy adres to klient.
 * Poza kontekstem żądania (skrypty, testy) zwraca null bez błędu.
 */
export async function getRequestContext(): Promise<{ ipAddress: string | null; userAgent: string | null }> {
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
    const ip = forwarded || h.get("x-real-ip")?.trim() || null;
    return { ipAddress: ip && ip.length <= 64 ? ip : null, userAgent: h.get("user-agent") };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}

export interface AuditLogParams {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  tx?: Prisma.TransactionClient;
}

/** Usuwa wrażliwe dane (hasła, tokeny, numery kart) przed zapisem w dzienniku zdarzeń. */
function sanitizeAuditPayload(data: unknown): unknown {
  if (!data || typeof data !== "object") {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(sanitizeAuditPayload);
  }

  const sensitiveKeys = new Set([
    "password",
    "token",
    "secret",
    "creditCard",
    "cardNumber",
    "cvv",
    "apiKey",
    "stripePaymentIntentId",
  ]);

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (sensitiveKeys.has(key.toLowerCase())) {
      sanitized[key] = "[WRAŻLIWE_UKRYTE]";
    } else if (typeof value === "object" && value !== null) {
      sanitized[key] = sanitizeAuditPayload(value);
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Rejestruje operację w trwałym dzienniku zdarzeń bazy danych (AuditLog).
 * Działa zarówno w kontekście istniejącej transakcji Prisma, jak i poza nią.
 */
export async function recordAuditLog(params: AuditLogParams): Promise<void> {
  const {
    userId,
    action,
    entity,
    entityId,
    oldValues,
    newValues,
    reason,
    ipAddress,
    userAgent,
    tx,
  } = params;

  const client = tx || prisma;

  try {
    const ctx = ipAddress === undefined || userAgent === undefined ? await getRequestContext() : { ipAddress: null, userAgent: null };
    const ip = ipAddress === undefined ? ctx.ipAddress : ipAddress;
    const ua = userAgent === undefined ? ctx.userAgent : userAgent;
    const sanitizedOld = oldValues !== undefined ? (sanitizeAuditPayload(oldValues) as Prisma.InputJsonValue) : Prisma.JsonNull;
    const sanitizedNew = newValues !== undefined ? (sanitizeAuditPayload(newValues) as Prisma.InputJsonValue) : Prisma.JsonNull;

    await client.auditLog.create({
      data: {
        userId: userId ?? null,
        action,
        entity,
        entityId: entityId ?? null,
        oldValues: sanitizedOld,
        newValues: sanitizedNew,
        reason: reason ?? null,
        ipAddress: ip ?? null,
        userAgent: ua ? ua.substring(0, 500) : null,
      },
    });
  } catch (err) {
    console.error("[AuditLogger] Błąd zapisu dziennika audytu:", err);
    if (tx) {
      throw err;
    }
  }
}
