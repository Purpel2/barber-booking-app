export interface CsvColumn<T> {
  header: string;
  accessor: (row: T) => string | number | boolean | null | undefined;
}

/**
 * Zabezpiecza komórkę przed CSV Formula Injection.
 * Jeśli komórka zaczyna się od znaków =, +, -, @, tabulacji lub powrotu karetki,
 * poprzedza ją apostrofem '.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  const str = String(value);

  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str.replace(/"/g, '""')}`;
  }

  if (str.includes('"') || str.includes(",") || str.includes("\n") || str.includes(";")) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Generuje zawartość CSV jako string wraz ze znacznikiem UTF-8 BOM.
 */
export function generateCsvString<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const BOM = "\uFEFF";
  const delimiter = ";";

  const headers = columns.map((col) => sanitizeCsvCell(col.header)).join(delimiter);
  const dataRows = rows.map((row) =>
    columns.map((col) => sanitizeCsvCell(col.accessor(row))).join(delimiter)
  );

  return `${BOM}${headers}\r\n${dataRows.join("\r\n")}`;
}

/**
 * Pobiera plik CSV w przeglądarce klienta.
 */
export function downloadCsvFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  const safeFilename = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  link.setAttribute("href", url);
  link.setAttribute("download", safeFilename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Skrót: nagłówki + wiersze (tablice) → plik CSV z ochroną przed Formula Injection. */
export function downloadCsvRows(filename: string, headers: string[], rows: (string | number | null | undefined)[][]): void {
  const columns: CsvColumn<(string | number | null | undefined)[]>[] = headers.map((header, i) => ({ header, accessor: (r) => r[i] }));
  downloadCsvFile(generateCsvString(rows, columns), filename);
}
