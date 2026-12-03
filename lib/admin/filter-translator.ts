import { subDays, endOfDay } from "date-fns";

export type FilterOperator =
  | "equals"
  | "not_equals"
  | "contains"
  | "not_contains"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "in"
  | "not_in"
  | "is_null"
  | "is_not_null";

export interface FilterCondition {
  id: string;
  field: string;
  operator: FilterOperator;
  value: unknown;
}

export interface FilterGroup {
  id: string;
  conjunction: "AND" | "OR";
  conditions: (FilterCondition | FilterGroup)[];
}

export interface FilterFieldSchema {
  id: string;
  label: string;
  type: "string" | "number" | "date" | "enum" | "boolean" | "computed";
  operators: FilterOperator[];
  options?: { label: string; value: string }[];
  placeholder?: string;
  customTranslator?: (operator: FilterOperator, value: unknown) => Record<string, unknown> | null;
}

/**
 * Tłumaczy pojedynczy warunek na składnię zapytania Prisma WHERE.
 */
function translateCondition(
  condition: FilterCondition,
  fieldMap: Map<string, FilterFieldSchema>
): Record<string, unknown> | null {
  const { field, operator, value } = condition;
  const fieldDef = fieldMap.get(field);

  if (!fieldDef) {
    return null;
  }

  if (fieldDef.customTranslator) {
    return fieldDef.customTranslator(operator, value);
  }

  switch (operator) {
    case "equals":
      return { [field]: value };
    case "not_equals":
      return { [field]: { not: value } };
    case "contains":
      return { [field]: { contains: String(value), mode: "insensitive" } };
    case "not_contains":
      return { [field]: { not: { contains: String(value), mode: "insensitive" } } };
    case "gt":
      return { [field]: { gt: value } };
    case "gte":
      return { [field]: { gte: value } };
    case "lt":
      return { [field]: { lt: value } };
    case "lte":
      return { [field]: { lte: value } };
    case "in":
      return Array.isArray(value) ? { [field]: { in: value } } : null;
    case "not_in":
      return Array.isArray(value) ? { [field]: { notIn: value } } : null;
    case "is_null":
      return { [field]: null };
    case "is_not_null":
      return { [field]: { not: null } };
    case "between": {
      if (Array.isArray(value) && value.length === 2) {
        return { [field]: { gte: value[0], lte: value[1] } };
      }
      return null;
    }
    default:
      return null;
  }
}

/**
 * Bezpiecznie tłumaczy strukturę FilterGroup na klauzulę Prisma WHERE wyłącznie po whiteliście pól.
 */
export function translateFilterGroupToPrisma(
  filterGroup: FilterGroup | null | undefined,
  fieldSchemas: FilterFieldSchema[]
): Record<string, unknown> {
  if (!filterGroup || !filterGroup.conditions || filterGroup.conditions.length === 0) {
    return {};
  }

  const fieldMap = new Map<string, FilterFieldSchema>(
    fieldSchemas.map((schema) => [schema.id, schema])
  );

  const subConditions: Record<string, unknown>[] = [];

  for (const item of filterGroup.conditions) {
    if ("conjunction" in item) {
      const nestedWhere = translateFilterGroupToPrisma(item, fieldSchemas);
      if (Object.keys(nestedWhere).length > 0) {
        subConditions.push(nestedWhere);
      }
    } else {
      const conditionWhere = translateCondition(item, fieldMap);
      if (conditionWhere) {
        subConditions.push(conditionWhere);
      }
    }
  }

  if (subConditions.length === 0) {
    return {};
  }

  if (subConditions.length === 1) {
    return subConditions[0];
  }

  return {
    [filterGroup.conjunction]: subConditions,
  };
}

export const CommonRelationalTranslators = {
  /**
   * Klient, którego ostatnia wizyta odbyła się dawniej niż X dni (np. "nieaktywny > 45 dni").
   */
  daysSinceLastVisit: (operator: FilterOperator, value: unknown): Record<string, unknown> | null => {
    const days = Number(value);
    if (!Number.isFinite(days)) return null;

    const thresholdDate = endOfDay(subDays(new Date(), days));

    if (operator === "gt" || operator === "gte") {
      return {
        reservations: {
          none: {
            startTime: { gte: thresholdDate },
            status: { in: ["CONFIRMED", "COMPLETED", "IN_PROGRESS"] },
          },
        },
      };
    }

    if (operator === "lt" || operator === "lte") {
      return {
        reservations: {
          some: {
            startTime: { gte: thresholdDate },
            status: { in: ["CONFIRMED", "COMPLETED", "IN_PROGRESS"] },
          },
        },
      };
    }

    return null;
  },

  /**
   * Klient, który skorzystał z usługi z danej kategorii (np. "broda").
   */
  hasBookedCategory: (operator: FilterOperator, value: unknown): Record<string, unknown> | null => {
    const categoryKey = String(value);
    if (!categoryKey) return null;

    const condition = {
      reservations: {
        some: {
          status: { in: ["CONFIRMED", "COMPLETED"] },
          services: {
            some: {
              service: {
                category: {
                  key: categoryKey,
                },
              },
            },
          },
        },
      },
    };

    return operator === "equals" ? condition : { NOT: condition };
  },

  /**
   * Klient, który posiada co najmniej N ostrzeżeń No-Show.
   */
  noShowCountFilter: (operator: FilterOperator, value: unknown): Record<string, unknown> | null => {
    const count = Number(value);
    if (!Number.isFinite(count)) return null;

    if (operator === "gte") return { noShowCount: { gte: count } };
    if (operator === "gt") return { noShowCount: { gt: count } };
    if (operator === "lte") return { noShowCount: { lte: count } };
    if (operator === "lt") return { noShowCount: { lt: count } };
    if (operator === "equals") return { noShowCount: count };

    return null;
  },

  /**
   * Klient, który posiada aktywną subskrypcję VIP.
   */
  isVipActive: (operator: FilterOperator, value: unknown): Record<string, unknown> | null => {
    const isVip = typeof value === "boolean" ? value : String(value) === "true";
    const now = new Date();
    const condition = {
      subscriptions: {
        some: {
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
      },
    };

    if (operator === "equals") {
      return isVip ? condition : { NOT: condition };
    }
    if (operator === "not_equals") {
      return isVip ? { NOT: condition } : condition;
    }
    return null;
  },
};
