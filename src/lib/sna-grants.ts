import * as XLSX from "xlsx";
import type {
  SnaGrantComponentSummary,
  SnaGrantField,
  SnaGrantRecord,
  SnaGrantSchoolSummary,
  SnaGrantSummary,
} from "./sna-grants-types";

// Version the export URL to bypass Google's stale cached workbook response.
const SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1YtvoYQy1VnDUxOqUMiD-CfrQ2ecqHxSlTtsaplTTYz4/export?format=xlsx&refresh=20261211";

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

function isAllocationHeader(value: unknown): boolean {
  const header = String(value ?? "").trim();
  if (!header) return false;

  return !/^(?:component\s+)?(?:total|block|expenditure)\b|^%\s*expenditure\b|^remaining\b/i.test(header);
}

function addSparshRecords(
  worksheet: XLSX.WorkSheet,
  rows: unknown[][],
  records: SnaGrantRecord[]
) {
  const headers = rows[7] ?? [];
  const components = fillMergedHeaders(rows[1] ?? [], 5);
  const subcomponents = fillMergedHeaders(rows[2] ?? [], 5);
  const totalRowIndex = rows.findIndex((row) => String(row[0] ?? "").trim().toUpperCase() === "TOTAL");
  const dataEndRow = totalRowIndex >= 0 ? totalRowIndex : rows.length;

  for (let rowIndex = 8; rowIndex < dataEndRow; rowIndex += 1) {
    const row = rows[rowIndex] ?? [];
    const schoolName = String(row[2] ?? "").trim();
    // The worksheet repeats block totals in blank-school rows; skip them to avoid double-counting.
    if (!schoolName) continue;

    const agencyCode = String(row[4] ?? "").trim();
    for (let column = 5; column < headers.length; column += 1) {
      const grantName = String(headers[column] ?? "").trim();
      const amountValue = row[column];
      if (
        !isAllocationHeader(grantName) ||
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
  return (await fetchSnaGrantData()).records;
}

export async function fetchSnaGrantData(): Promise<{
  records: SnaGrantRecord[];
  summary: SnaGrantSummary;
  schoolSummaries: SnaGrantSchoolSummary[];
}> {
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
  const rows = rowsFor(sparshWorksheet);
  const headers = rows[7] ?? [];
  const components = fillMergedHeaders(rows[1] ?? [], 5);
  const totalRow = rows.find((row) => String(row[0] ?? "").trim().toUpperCase() === "TOTAL") ?? [];
  const totalRowIndex = rows.findIndex((row) => String(row[0] ?? "").trim().toUpperCase() === "TOTAL");
  const overallTotalColumn = headers.findIndex((header) => /^total$/i.test(String(header).trim()));
  const componentColumnsEnd = overallTotalColumn >= 0 ? overallTotalColumn : headers.length;
  const componentSummaries = new Map<string, SnaGrantComponentSummary>();
  for (let column = 5; column < componentColumnsEnd; column += 1) {
    const componentName = String(components[column] ?? "").trim();
    if (!componentName) continue;

    const component = componentSummaries.get(componentName) ?? {
      name: componentName,
      allocation: 0,
      block: 0,
      expenditure: 0,
    };
    const header = String(headers[column] ?? "").trim();
    const value = Number(totalRow[column]);
    if (isAllocationHeader(headers[column])) {
      if (Number.isFinite(value)) component.allocation += value;
    } else if (/^(?:component\s+)?block$/i.test(header)) {
      if (Number.isFinite(value)) component.block += value;
    } else if (/^(?:component\s+)?expenditure$/i.test(header)) {
      if (Number.isFinite(value)) component.expenditure += value;
    }
    componentSummaries.set(componentName, component);
  }

  const overall = {
    allocation: Number(totalRow[headers.findIndex((header) => /^total$/i.test(String(header).trim()))]),
    block: Number(totalRow[headers.findIndex((header) => /^block$/i.test(String(header).trim()))]),
    expenditure: Number(totalRow[headers.findIndex((header) => /^expenditure$/i.test(String(header).trim()))]),
    remaining: Number(totalRow[headers.findIndex((header) => /^remaining\s*amount$/i.test(String(header).trim()))]),
  };
  const overallExpenditureColumn = headers.findIndex(
    (header) => /^expenditure$/i.test(String(header).trim())
  );
  const schoolSummaryMap = new Map<string, SnaGrantSchoolSummary>();
  for (let rowIndex = 8; rowIndex < (totalRowIndex >= 0 ? totalRowIndex : rows.length); rowIndex += 1) {
    const row = rows[rowIndex] ?? [];
    const schoolName = String(row[2] ?? "").trim();
    if (!schoolName) continue;

    const agencyCode = String(row[4] ?? "").trim();
    const key = `${schoolName}|${agencyCode}`;
    const schoolSummary = schoolSummaryMap.get(key) ?? {
      schoolName,
      agencyCode,
      expenditure: 0,
      components: [],
    };
    const overallSchoolExpenditure = Number(row[overallExpenditureColumn]);
    if (Number.isFinite(overallSchoolExpenditure)) {
      schoolSummary.expenditure += overallSchoolExpenditure;
    }

    const schoolComponents = new Map(schoolSummary.components.map((component) => [component.name, component]));
    for (let column = 5; column < componentColumnsEnd; column += 1) {
      if (!/^(?:component\s+)?expenditure$/i.test(String(headers[column] ?? "").trim())) continue;
      const componentName = String(components[column] ?? "").trim();
      if (!componentName) continue;
      const component = schoolComponents.get(componentName) ?? { name: componentName, expenditure: 0 };
      const value = Number(row[column]);
      if (Number.isFinite(value)) component.expenditure += value;
      schoolComponents.set(componentName, component);
    }
    schoolSummary.components = Array.from(schoolComponents.values());
    schoolSummaryMap.set(key, schoolSummary);
  }

  const summary: SnaGrantSummary = {
    allocation: Number.isFinite(overall.allocation) ? overall.allocation : records.reduce((sum, record) => sum + Number(record.amount.replace(/,/g, "")), 0),
    block: Number.isFinite(overall.block) ? overall.block : 0,
    expenditure: Number.isFinite(overall.expenditure) ? overall.expenditure : 0,
    remaining: Number.isFinite(overall.remaining) ? overall.remaining : 0,
    components: Array.from(componentSummaries.values()).sort((a, b) => a.name.localeCompare(b.name)),
  };

  const schoolSummaries = Array.from(schoolSummaryMap.values()).map((schoolSummary) => ({
    ...schoolSummary,
    components: schoolSummary.components.sort((a, b) => a.name.localeCompare(b.name)),
  }));
  return { records, summary, schoolSummaries };
}
