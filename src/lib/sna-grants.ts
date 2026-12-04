import * as XLSX from "xlsx";
import type { SnaGrantField, SnaGrantRecord } from "./sna-grants-types";

const SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1YtvoYQy1VnDUxOqUMiD-CfrQ2ecqHxSlTtsaplTTYz4/export?format=xlsx";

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

function rowFields(
  headers: unknown[],
  row: unknown[],
  startColumn = 0,
  endColumn = headers.length
): SnaGrantField[] {
  const fields: SnaGrantField[] = [];
  for (let column = startColumn; column < endColumn; column += 1) {
    const item = field(headers[column], row[column]);
    if (item) fields.push(item);
  }
  return fields;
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

function addSnaHeadRecords(
  worksheet: XLSX.WorkSheet,
  rows: unknown[][],
  records: SnaGrantRecord[]
) {
  const headers = rows[5] ?? [];
  const grantColumns = [3, 6];

  for (let rowIndex = 6; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? [];
    const schoolName = String(row[1] ?? "").trim();
    if (!schoolName) continue;

    const agencyCode = String(row[2] ?? "").trim();
    for (const column of grantColumns) {
      const amountValue = row[column];
      const amount = displayValue(amountValue, "Amount");
      if (typeof amountValue !== "number" || amountValue <= 0) continue;

      const grantName = String(rows[4]?.[column] ?? "SNA grant").trim();
      const details = rowFields(headers, row, 1);
      records.push({
        id: `sna-${rowIndex}-${column}`,
        schoolName,
        agencyCode,
        grantName,
        sourceSheet: "SNA 2026-27",
        amount,
        fields: [
          { label: "Sanction date", value: displayValue(rows[3]?.[column], "Date") },
          ...details,
        ],
        sanctionUrl: linkAt(worksheet, 1, column),
        guidelinesUrl: linkAt(worksheet, 2, column),
      });
    }
  }
}

function addSparshRecords(
  worksheet: XLSX.WorkSheet,
  rows: unknown[][],
  snaWorksheet: XLSX.WorkSheet,
  records: SnaGrantRecord[]
) {
  const headers = rows[7] ?? [];
  const summaryFieldsStart = 27;

  for (let rowIndex = 8; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? [];
    const schoolName = String(row[2] ?? "").trim();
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

      let sanctionUrl = linkAt(worksheet, 5, column);
      let guidelinesUrl = linkAt(worksheet, 6, column);
      if (/composite school grant/i.test(grantName)) {
        const elementary = /elementary/i.test(grantName);
        const snaColumn = elementary ? 6 : 3;
        sanctionUrl ??= linkAt(snaWorksheet, 1, snaColumn);
        guidelinesUrl ??= linkAt(snaWorksheet, 2, snaColumn);
      }

      const details: SnaGrantField[] = [
        field("School name in SPARSH", row[1]),
        field("Agency name as per SNA", row[3]),
        field("Component", rows[1]?.[column]),
        field("Subcomponent", rows[2]?.[column]),
        field("Budget head", rows[3]?.[column]),
        field("Allocation date", rows[4]?.[column]),
        field("Sanction number", rows[5]?.[column]),
        field("Guideline number", rows[6]?.[column]),
        field("Grant amount", amountValue),
        ...rowFields(headers, row, summaryFieldsStart),
      ].filter((item): item is SnaGrantField => item !== null);

      records.push({
        id: `sparsh-${rowIndex}-${column}`,
        schoolName,
        agencyCode,
        grantName,
        sourceSheet: "SPARSH 2026-27",
        amount: displayValue(amountValue, "Grant amount"),
        fields: details,
        sanctionUrl,
        guidelinesUrl,
      });
    }
  }
}

function addFundAllocationRecords(rows: unknown[][], records: SnaGrantRecord[]) {
  const headers = rows[0] ?? [];
  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? [];
    const schoolName = String(row[2] ?? "").trim();
    const grantName = String(row[7] ?? "").trim();
    if (!schoolName || !grantName) continue;

    const amountValue = row[8];
    records.push({
      id: `fund-${rowIndex}`,
      schoolName,
      agencyCode: String(row[1] ?? "").trim(),
      grantName,
      sourceSheet: "FUND ALLOCATION",
      amount: displayValue(amountValue, "Total Limit"),
      fields: rowFields(headers, row),
    });
  }
}

export async function fetchSnaGrantRecords(): Promise<SnaGrantRecord[]> {
  const response = await fetch(SHEET_URL, { next: { revalidate: 900 } });
  if (!response.ok) {
    throw new Error(`Spreadsheet export returned ${response.status}`);
  }

  const workbook = XLSX.read(await response.arrayBuffer(), { type: "array" });
  const sparshWorksheet = workbook.Sheets["SPARSH 2026-27"];
  const snaWorksheet = workbook.Sheets["SNA 2026-27"];
  const fundWorksheet = workbook.Sheets["FUND ALLOCATION"];
  if (!sparshWorksheet || !snaWorksheet || !fundWorksheet) {
    throw new Error("The spreadsheet is missing one or more expected worksheets");
  }

  const records: SnaGrantRecord[] = [];
  addSnaHeadRecords(snaWorksheet, rowsFor(snaWorksheet), records);
  addSparshRecords(sparshWorksheet, rowsFor(sparshWorksheet), snaWorksheet, records);
  addFundAllocationRecords(rowsFor(fundWorksheet), records);
  return records;
}
