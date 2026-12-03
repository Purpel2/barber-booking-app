import { describe, it, expect } from "vitest";
import {
  translateFilterGroupToPrisma,
  CommonRelationalTranslators,
  type FilterGroup,
  type FilterFieldSchema,
} from "@/lib/admin/filter-translator";

describe("Filtry odbiorców → warunek Prisma", () => {
  const testSchemas: FilterFieldSchema[] = [
    {
      id: "name",
      label: "Nazwisko",
      type: "string",
      operators: ["equals", "contains"],
    },
    {
      id: "price",
      label: "Cena",
      type: "number",
      operators: ["equals", "gte", "lte", "between"],
    },
    {
      id: "role",
      label: "Rola",
      type: "enum",
      operators: ["equals", "in"],
    },
    {
      id: "inactiveDays",
      label: "Dni bez wizyty",
      type: "computed",
      operators: ["gt", "gte", "lt"],
      customTranslator: CommonRelationalTranslators.daysSinceLastVisit,
    },
    {
      id: "bookedCategory",
      label: "Kategoria usługi",
      type: "computed",
      operators: ["equals", "not_equals"],
      customTranslator: CommonRelationalTranslators.hasBookedCategory,
    },
    {
      id: "noShowStrikes",
      label: "Ostrzeżenia No-Show",
      type: "computed",
      operators: ["gte", "gt"],
      customTranslator: CommonRelationalTranslators.noShowCountFilter,
    },
  ];

  it("zwraca pusty obiekt dla pustej lub niezdefiniowanej grupy filtrów", () => {
    expect(translateFilterGroupToPrisma(null, testSchemas)).toEqual({});
    expect(translateFilterGroupToPrisma({ id: "1", conjunction: "AND", conditions: [] }, testSchemas)).toEqual({});
  });

  it("tłumaczy proste warunki na klauzule Prisma WHERE", () => {
    const group: FilterGroup = {
      id: "g1",
      conjunction: "AND",
      conditions: [
        { id: "c1", field: "name", operator: "contains", value: "Kowalski" },
        { id: "c2", field: "price", operator: "gte", value: 100 },
      ],
    };

    const where = translateFilterGroupToPrisma(group, testSchemas);

    expect(where).toEqual({
      AND: [
        { name: { contains: "Kowalski", mode: "insensitive" } },
        { price: { gte: 100 } },
      ],
    });
  });

  it("tłumaczy warunki z operatorem OR i zagnieżdżonymi podgrupami", () => {
    const group: FilterGroup = {
      id: "g1",
      conjunction: "OR",
      conditions: [
        { id: "c1", field: "role", operator: "in", value: ["ADMIN", "STAFF"] },
        {
          id: "g2",
          conjunction: "AND",
          conditions: [
            { id: "c2", field: "name", operator: "equals", value: "Adam" },
            { id: "c3", field: "price", operator: "between", value: [50, 150] },
          ],
        },
      ],
    };

    const where = translateFilterGroupToPrisma(group, testSchemas);

    expect(where).toEqual({
      OR: [
        { role: { in: ["ADMIN", "STAFF"] } },
        {
          AND: [
            { name: "Adam" },
            { price: { gte: 50, lte: 150 } },
          ],
        },
      ],
    });
  });

  it("tłumaczy relacyjny warunek wyliczany daysSinceLastVisit (Test Zachcianek nr 5)", () => {
    const group: FilterGroup = {
      id: "g1",
      conjunction: "AND",
      conditions: [
        { id: "c1", field: "inactiveDays", operator: "gt", value: 45 },
      ],
    };

    const where = translateFilterGroupToPrisma(group, testSchemas) as {
      reservations: {
        none: {
          status: { in: string[] };
          startTime: { gte: Date };
        };
      };
    };

    expect(where.reservations).toBeDefined();
    expect(where.reservations.none).toBeDefined();
    expect(where.reservations.none.status.in).toContain("CONFIRMED");
    expect(where.reservations.none.startTime.gte).toBeInstanceOf(Date);
  });

  it("tłumaczy relacyjny warunek hasBookedCategory dla usług (np. 'broda')", () => {
    const group: FilterGroup = {
      id: "g1",
      conjunction: "AND",
      conditions: [
        { id: "c1", field: "bookedCategory", operator: "equals", value: "BEARD" },
      ],
    };

    const where = translateFilterGroupToPrisma(group, testSchemas) as {
      reservations: {
        some: {
          services: {
            some: {
              service: {
                category: {
                  key: string;
                };
              };
            };
          };
        };
      };
    };

    expect(where.reservations.some.services.some.service.category.key).toBe("BEARD");
  });

  it("tłumaczy warunek wyliczany noShowStrikes", () => {
    const group: FilterGroup = {
      id: "g1",
      conjunction: "AND",
      conditions: [
        { id: "c1", field: "noShowStrikes", operator: "gte", value: 3 },
      ],
    };

    const where = translateFilterGroupToPrisma(group, testSchemas);
    expect(where).toEqual({ noShowCount: { gte: 3 } });
  });

  it("bezwzględnie ignoruje pola, które nie znajdują się na whiteliście schematu (ochrona przed wstrzykiwaniem)", () => {
    const group: FilterGroup = {
      id: "g1",
      conjunction: "AND",
      conditions: [
        { id: "c1", field: "name", operator: "equals", value: "Jan" },
        { id: "c2", field: "malicious_field_sql_injection", operator: "equals", value: "DROP TABLE" },
      ],
    };

    const where = translateFilterGroupToPrisma(group, testSchemas);

    expect(where).toEqual({ name: "Jan" });
  });
});
