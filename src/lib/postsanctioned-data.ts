import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import * as XLSX from "xlsx";

const POSTSANCTIONED_FILE = "files/postsanctioned/03302026215855PMcardre sanction post.xlsx";

export type PostSanctionedRow = Record<string, string>;

export type PostSanctionedData = {
  name: string;
  headers: string[];
  rows: PostSanctionedRow[];
  totalRows: number;
};

// Column group headers (row 0 of the Excel)
export const COLUMN_GROUPS = {
  sanctioned: ["AAO I", "AAO II", "Jr Acct", "TOTAL"],
  posted: ["AAOI", "AAOII", "JRA", "TOTAL"],
};

// Normalized column names used internally
const headerMapping: Record<string, string> = {
  "s.no.": "sno",
  "office id": "office_id",
  "office , department,place, district": "office",
  "aao i": "sanctioned_aao1",
  "aao ii": "sanctioned_aao2",
  "jr acct": "sanctioned_jra",
  "aaoi": "posted_aao1",
  "aaoii": "posted_aao2",
  "jra": "posted_jra",
};

export const readPostSanctionedData = cache(async function readPostSanctionedData(): Promise<PostSanctionedData> {
  const fullPath = path.join(process.cwd(), "public", POSTSANCTIONED_FILE);
  const fileBuffer = await fs.readFile(fullPath);
  const workbook = XLSX.read(fileBuffer, { type: "buffer" });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  
  // Read as array of arrays (raw mode)
  const rawRows = XLSX.utils.sheet_to_json<(string | number | boolean | null | undefined)[]>(worksheet, {
    header: 1,
    defval: "",
    raw: false,
  });

  // Row 0 = group headers, Row 1 = actual column headers
  if (rawRows.length < 2) {
    return { name: sheetName, headers: [], rows: [], totalRows: 0 };
  }

  const rawHeaders = rawRows[1] as string[];
  
  // Build normalized headers and map
  const normalizedHeaders: string[] = [];
  const colIndexToKey: string[] = [];
  
  // Track "TOTAL" column occurrences to differentiate sanctioned_total vs posted_total
  let totalCount = 0;
  for (let i = 0; i < rawHeaders.length; i++) {
    const raw = String(rawHeaders[i] ?? "").trim().toLowerCase();
    if (raw === "total") {
      totalCount++;
      if (totalCount === 1) {
        normalizedHeaders.push("sanctioned_total");
        colIndexToKey.push("sanctioned_total");
      } else {
        normalizedHeaders.push("posted_total");
        colIndexToKey.push("posted_total");
      }
    } else if (headerMapping[raw] !== undefined) {
      const key = headerMapping[raw];
      normalizedHeaders.push(key);
      colIndexToKey.push(key);
    } else {
      // Fallback: clean up the header
      const cleanKey = raw.replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || `col_${i}`;
      normalizedHeaders.push(cleanKey);
      colIndexToKey.push(cleanKey);
    }
  }

  // Process data rows (from row 2 onwards)
  const rows: PostSanctionedRow[] = [];
  for (let r = 2; r < rawRows.length; r++) {
    const rawRow = rawRows[r] as (string | number | boolean | null | undefined)[];
    // Skip completely empty rows
    if (!rawRow || rawRow.every((cell) => cell === "" || cell === null || cell === undefined)) {
      continue;
    }

    const row: PostSanctionedRow = {};
    for (let c = 0; c < colIndexToKey.length; c++) {
      const key = colIndexToKey[c];
      const cellValue = rawRow[c] !== null && rawRow[c] !== undefined ? String(rawRow[c]) : "";
      row[key] = cellValue;
    }
    rows.push(row);
  }

  return {
    name: "Post Sanctioned Cadre",
    headers: normalizedHeaders,
    rows,
    totalRows: rows.length,
  };
});