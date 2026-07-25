import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import * as XLSX from "xlsx";

const POSTSANCTIONED_FILE = "files/postsanctioned/03302026215855PMcardre sanction post.xlsx";

export type PostSanctionedRow = Record<string, string>;

export type PostSanctionedData = {
  name: string;
  headers: string[];
  displayHeaders: string[];
  rows: PostSanctionedRow[];
  totalRows: number;
  totalCounts: { aao1: number; aao2: number; jra: number };
};

// Normalized column names used internally
const headerMapping: Record<string, string> = {
  "s.no.": "sno",
  "oi": "office_id",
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
    return { name: sheetName, headers: [], displayHeaders: [], rows: [], totalRows: 0, totalCounts: { aao1: 0, aao2: 0, jra: 0 } };
  }

  const groupHeaders = rawRows[0] as string[];
  const rawHeaders = rawRows[1] as string[];
  
  // Build display headers: use row 1 where non-empty, otherwise use row 0
  const displayHeaders: string[] = [];
  for (let i = 0; i < rawHeaders.length; i++) {
    const h = String(rawHeaders[i] ?? "").trim();
    if (h) {
      displayHeaders.push(h);
    } else {
      displayHeaders.push(String(groupHeaders[i] ?? "").trim());
    }
  }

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
      // For first 3 columns, use group header as key
      const groupRaw = String(groupHeaders[i] ?? "").trim().toLowerCase();
      const groupKey = headerMapping[groupRaw];
      if (groupKey) {
        normalizedHeaders.push(groupKey);
        colIndexToKey.push(groupKey);
      } else {
        // Fallback: clean up the header
        const cleanKey = raw.replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || `col_${i}`;
        normalizedHeaders.push(cleanKey);
        colIndexToKey.push(cleanKey);
      }
    }
  }

  // Process data rows (from row 2 onwards)
  const rows: PostSanctionedRow[] = [];
  let totalCounts = { aao1: 0, aao2: 0, jra: 0 };
  
  for (let r = 2; r < rawRows.length; r++) {
    const rawRow = rawRows[r] as (string | number | boolean | null | undefined)[];
    // Skip completely empty rows
    if (!rawRow || rawRow.every((cell) => cell === "" || cell === null || cell === undefined)) {
      continue;
    }

    // Check if this is the totals row (first 3 columns empty, has numbers in sanctioned columns)
    const sno = String(rawRow[0] ?? "").trim();
    const oi = String(rawRow[1] ?? "").trim();
    const office = String(rawRow[2] ?? "").trim();
    const s1 = String(rawRow[3] ?? "").trim();
    const s2 = String(rawRow[4] ?? "").trim();
    const sj = String(rawRow[5] ?? "").trim();
    
    if (!sno && !oi && !office && s1 && s2 && sj) {
      // This is the totals row - extract the counts
      totalCounts = {
        aao1: Number(s1) || 0,
        aao2: Number(s2) || 0,
        jra: Number(sj) || 0,
      };
      continue; // Skip this row from data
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
    displayHeaders,
    rows,
    totalRows: rows.length,
    totalCounts,
  };
});