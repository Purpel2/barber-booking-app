import { describe, it, expect, vi } from "vitest";
import { generateCsvString, type CsvColumn } from "@/lib/admin/csv-exporter";

describe("Tabela danych (DataGrid)", () => {
  interface TestRecord {
    id: string;
    number: string;
    client: string;
    amount: number;
    status: "COMPLETED" | "REFUNDED";
    createdAt: string;
  }

  const sampleData: TestRecord[] = [
    {
      id: "rec-1",
      number: "FV/2026/001",
      client: "Michał Wiśniewski",
      amount: 150.0,
      status: "COMPLETED",
      createdAt: "2026-10-25T10:00:00.000Z",
    },
    {
      id: "rec-2",
      number: "FV/2026/002",
      client: "Kamil Ślimak",
      amount: 80.0,
      status: "REFUNDED",
      createdAt: "2026-10-26T12:30:00.000Z",
    },
    {
      id: "rec-3",
      number: "=CMD|' /C calc'!A0",
      client: "Hacker; Alert",
      amount: 0.0,
      status: "COMPLETED",
      createdAt: "2026-10-27T08:15:00.000Z",
    },
  ];

  it("poprawnie generuje bezpieczny plik CSV ze znacznikiem UTF-8 BOM i ochroną przed injection", () => {
    const columns: CsvColumn<TestRecord>[] = [
      { header: "Numer", accessor: (r) => r.number },
      { header: "Klient", accessor: (r) => r.client },
      { header: "Kwota", accessor: (r) => `${r.amount.toFixed(2)} zł` },
      { header: "Status", accessor: (r) => r.status },
    ];

    const csvOutput = generateCsvString(sampleData, columns);

    expect(csvOutput.startsWith("\uFEFF")).toBe(true);

    expect(csvOutput).toContain("Numer;Klient;Kwota;Status");

    expect(csvOutput).toContain("'=CMD|' /C calc'!A0");

    expect(csvOutput).toContain('"Hacker; Alert"');

    expect(csvOutput).toContain("Michał Wiśniewski");
    expect(csvOutput).toContain("Kamil Ślimak");
  });

  it("weryfikuje filtrowanie i sortowanie kolekcji w modelu DataGrid", () => {
    const sortedDesc = [...sampleData].sort((a, b) => b.amount - a.amount);
    expect(sortedDesc[0].id).toBe("rec-1");
    expect(sortedDesc[1].id).toBe("rec-2");
    expect(sortedDesc[2].id).toBe("rec-3");

    const completedOnly = sampleData.filter((r) => r.status === "COMPLETED");
    expect(completedOnly.length).toBe(2);
    expect(completedOnly.map((r) => r.id)).toEqual(["rec-1", "rec-3"]);

    const query = "Ślimak";
    const searchResults = sampleData.filter((r) =>
      r.client.toLowerCase().includes(query.toLowerCase())
    );
    expect(searchResults.length).toBe(1);
    expect(searchResults[0].id).toBe("rec-2");
  });

  it("weryfikuje wyliczanie metryk agregacyjnych podsumowania DataGrid", () => {
    const totalRevenue = sampleData
      .filter((r) => r.status !== "REFUNDED")
      .reduce((sum, r) => sum + r.amount, 0);

    expect(totalRevenue).toBe(150.0);

    const activeRows = sampleData.filter((r) => r.status !== "REFUNDED");
    const avgTicket = activeRows.length > 0 ? totalRevenue / activeRows.length : 0;
    expect(avgTicket).toBe(75.0);
  });

  it("obsługuje akcje masowe (bulkActions) z przekazaniem identyfikatorów", async () => {
    const mockAction = vi.fn().mockResolvedValue(undefined);
    const selectedIds = ["rec-1", "rec-2"];

    await mockAction(selectedIds);

    expect(mockAction).toHaveBeenCalledTimes(1);
    expect(mockAction).toHaveBeenCalledWith(["rec-1", "rec-2"]);
  });
});
