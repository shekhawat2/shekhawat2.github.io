import * as XLSX from "xlsx";
import type { SnaGrantField, SnaGrantRecord } from "./sna-grants-types";

// Version the export URL to bypass Google's stale cached workbook response.
const SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1YtvoYQy1VnDUxOqUMiD-CfrQ2ecqHxSlTtsaplTTYz4/export?format=xlsx&refresh=20261204";

export const SNA_GRANTS_CACHE_TAG = "sna-grants";

function displayValue(value: unknown, label: string): string {
  if (value === undefined || value === null || value === "") return "";

  if (typeof value === "number") {
    if (/date|validity/i.test(label)) {
      return XLSX.SSF.format("dd/mm/yyyy", value).replaceAll("/", ".");
    }
    if (/%|percent/i.test(label)) {
      return `${value.toFixed(2)}%`;
    }
    if (/amount|expenditure|withdrawn|limit|remaining|block amt|diff|grant/i.test(label)) {
      return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
    }
    return String(value);
  }

  return String(value).trim();
}

function field(label: unknown, value: unknown): SnaGrantField | null {
  const fieldLabel = String(label ?? "").trim();
  const fieldValue = displayValue(value, fieldLabel);
  if (!fieldLabel || !fieldValue) return null;
  return { label: fieldLabel, value: fieldValue };
}

function linkAt(worksheet: XLSX.WorkSheet, row: number, column: number): string | undefined {
  const cell = worksheet[XLSX.utils.encode_cell({ r: row, c: column })];
  const target = cell?.l?.Target;
  if (typeof target !== "string" || !target.startsWith("https://")) return undefined;

  const fileId = target.match(/^https:\/\/drive\.google\.com\/file\/d\/([^/?]+)/)?.[1];
  return fileId
    ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`
    : target;
}

function rowsFor(worksheet: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: "",
    raw: true,
  });
}

function fillMergedHeaders(row: unknown[], startColumn: number): unknown[] {
  const result = [...row];
  let currentValue: unknown;

  for (let column = startColumn; column < row.length; column += 1) {
    if (row[column] !== undefined && row[column] !== null && String(row[column]).trim()) {
      currentValue = row[column];
    } else if (currentValue !== undefined) {
      result[column] = currentValue;
    }
  }

  return result;
}

function addSparshRecords(
  worksheet: XLSX.WorkSheet,
  rows: unknown[][],
  records: SnaGrantRecord[]
) {
  const headers = rows[7] ?? [];
  const components = fillMergedHeaders(rows[1] ?? [], 5);
  const subcomponents = fillMergedHeaders(rows[2] ?? [], 5);

  for (let rowIndex = 8; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? [];
    const schoolName = String(row[2] ?? "").trim();
    // The worksheet repeats block totals in blank-school rows; skip them to avoid double-counting.
    if (!schoolName) continue;

    const agencyCode = String(row[4] ?? "").trim();
    for (let column = 5; column <= 26; column += 1) {
      const grantName = String(headers[column] ?? "").trim();
      const amountValue = row[column];
      if (
        !grantName ||
        /component total/i.test(grantName) ||
        typeof amountValue !== "number" ||
        amountValue <= 0
      ) {
        continue;
      }

      const sanctionUrl = linkAt(worksheet, 5, column);
      const guidelinesUrl = linkAt(worksheet, 6, column);
      const component = String(components[column] ?? "").trim();
      const subcomponent = String(subcomponents[column] ?? "").trim();

      const details: SnaGrantField[] = [
        field("School name in SPARSH", row[1]),
        field("Agency name as per SNA", row[3]),
        field("Component", component),
        field("Subcomponent", subcomponent),
        field("Budget head", rows[3]?.[column]),
        field("Allocation date", rows[4]?.[column]),
        field("Sanction number", rows[5]?.[column]),
        field("Guideline number", rows[6]?.[column]),
        field("Grant amount", amountValue),
      ].filter((item): item is SnaGrantField => item !== null);

      records.push({
        id: `sparsh-${rowIndex}-${column}`,
        schoolName,
        agencyCode,
        grantName,
        component,
        subcomponent,
        sourceSheet: "SPARSH 2026-27",
        amount: displayValue(amountValue, "Grant amount"),
        fields: details,
        sanctionUrl,
        guidelinesUrl,
      });
    }
  }
}

export async function fetchSnaGrantRecords(): Promise<SnaGrantRecord[]> {
  const response = await fetch(SHEET_URL, {
    cache: "force-cache",
    next: { tags: [SNA_GRANTS_CACHE_TAG] },
  });
  if (!response.ok) {
    throw new Error(`Spreadsheet export returned ${response.status}`);
  }

  const workbook = XLSX.read(await response.arrayBuffer(), { type: "array" });
  const sparshWorksheet = workbook.Sheets["SPARSH 2026-27"];
  if (!sparshWorksheet) {
    throw new Error("The spreadsheet is missing the SPARSH 2026-27 worksheet");
  }

  const records: SnaGrantRecord[] = [];
  addSparshRecords(sparshWorksheet, rowsFor(sparshWorksheet), records);
  return records;
}
