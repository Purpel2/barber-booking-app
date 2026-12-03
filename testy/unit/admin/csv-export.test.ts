import { describe, it, expect } from "vitest";
import { sanitizeCsvCell, generateCsvString } from "@/lib/admin/csv-exporter";

describe("Eksport CSV", () => {
  it("dodaje apostrof na początku komórek zawierających niebezpieczne znaki formuł (OWASP Formula Injection)", () => {
    expect(sanitizeCsvCell("=1+1")).toBe("'=1+1");
    expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeCsvCell("-5")).toBe("'-5");
    expect(sanitizeCsvCell("@SUM(A1:A10)")).toBe("'@SUM(A1:A10)");
    expect(sanitizeCsvCell("\tTAB")).toBe("'\tTAB");
  });

  it("poprawnie escapuje cudzysłowy i średniki", () => {
    expect(sanitizeCsvCell('Tekst z "cudzysłowem"')).toBe('"Tekst z ""cudzysłowem"""');
    expect(sanitizeCsvCell("Tekst ze ; średnikiem")).toBe('"Tekst ze ; średnikiem"');
    expect(sanitizeCsvCell("Zwykły tekst")).toBe("Zwykły tekst");
    expect(sanitizeCsvCell(null)).toBe("");
    expect(sanitizeCsvCell(undefined)).toBe("");
  });

  it("generuje kompletny plik CSV ze znacznikiem UTF-8 BOM i polskimi znakami", () => {
    const data = [
      { id: "1", name: "Michał Strzyżenie", price: 80 },
      { id: "2", name: "Pielęgnacja Brody", price: 60 },
    ];

    const columns = [
      { header: "ID", accessor: (r: (typeof data)[0]) => r.id },
      { header: "Nazwa Usługi", accessor: (r: (typeof data)[0]) => r.name },
      { header: "Cena (zł)", accessor: (r: (typeof data)[0]) => r.price },
    ];

    const csv = generateCsvString(data, columns);

    expect(csv.startsWith("\uFEFF")).toBe(true);

    expect(csv).toContain("ID;Nazwa Usługi;Cena (zł)");
    expect(csv).toContain("1;Michał Strzyżenie;80");
    expect(csv).toContain("2;Pielęgnacja Brody;60");
  });
});
