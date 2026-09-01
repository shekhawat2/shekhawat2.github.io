#!/usr/bin/env node

/** Rebuild the post-sanctioned snapshot JSON from the Excel workbook. */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import XLSX from "xlsx";

const excelPath = path.join(process.cwd(), "public", "files", "postsanctioned", "03302026215855PMcardre sanction post.xlsx");
const publicPath = path.join(process.cwd(), "public", "postsanctioned", "postsanctioned-snapshot.json");
const rsacsSnapshotPath = path.join(process.cwd(), "public", "rsacs", "rsacs-base-snapshot.json");

const headerMapping = {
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

async function main() {
  const buffer = await readFile(excelPath);
  const versionHash = createHash("sha1");
  versionHash.update(buffer);

  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "", raw: false });

  if (rawRows.length < 2) {
    throw new Error("Excel file has fewer than 2 rows (need a header row and data).");
  }

  // Locate the column-header row automatically: it is the first row whose cells match
  // several known header names. This keeps parsing working whether the sheet starts
  // with a group-header row above it (older layout) or directly with the column
  // headers (newer layout).
  const knownHeaderNames = new Set([...Object.keys(headerMapping), "total"]);
  const countHeaderMatches = (row) =>
    (row ?? []).filter((cell) => knownHeaderNames.has(String(cell ?? "").trim().toLowerCase())).length;

  let headerRowIndex = -1;
  for (let i = 0; i < Math.min(rawRows.length, 10); i++) {
    if (countHeaderMatches(rawRows[i]) >= 3) {
      headerRowIndex = i;
      break;
    }
  }
  if (headerRowIndex === -1) {
    throw new Error("Could not locate the column header row in the Excel file (no row matched known header names).");
  }

  const groupHeaders = headerRowIndex > 0 ? rawRows[headerRowIndex - 1] : [];
  const rawHeaders = rawRows[headerRowIndex];

  // Build display headers
  const displayHeaders = [];
  for (let i = 0; i < rawHeaders.length; i++) {
    const h = String(rawHeaders[i] ?? "").trim();
    displayHeaders.push(h || String(groupHeaders[i] ?? "").trim());
  }

  // Build normalized headers
  const normalizedHeaders = [];
  const colIndexToKey = [];
  let totalCount = 0;

  for (let i = 0; i < rawHeaders.length; i++) {
    const raw = String(rawHeaders[i] ?? "").trim().toLowerCase();
    if (raw === "total") {
      totalCount++;
      const key = totalCount === 1 ? "sanctioned_total" : "posted_total";
      normalizedHeaders.push(key);
      colIndexToKey.push(key);
    } else if (headerMapping[raw] !== undefined) {
      const key = headerMapping[raw];
      normalizedHeaders.push(key);
      colIndexToKey.push(key);
    } else {
      const groupRaw = String(groupHeaders[i] ?? "").trim().toLowerCase();
      const groupKey = headerMapping[groupRaw];
      if (groupKey) {
        normalizedHeaders.push(groupKey);
        colIndexToKey.push(groupKey);
      } else {
        const cleanKey = raw.replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || `col_${i}`;
        normalizedHeaders.push(cleanKey);
        colIndexToKey.push(cleanKey);
      }
    }
  }

  // Process data rows
  const rows = [];
  let totalCounts = { aao1: 0, aao2: 0, jra: 0 };

  for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
    const rawRow = rawRows[r];
    if (!rawRow || rawRow.every((cell) => cell === "" || cell === null || cell === undefined)) {
      continue;
    }

    const sno = String(rawRow[0] ?? "").trim();
    const oi = String(rawRow[1] ?? "").trim();
    const office = String(rawRow[2] ?? "").trim();
    const s1 = String(rawRow[3] ?? "").trim();
    const s2 = String(rawRow[4] ?? "").trim();
    const sj = String(rawRow[5] ?? "").trim();

    if (!sno && !oi && !office && s1 && s2 && sj) {
      totalCounts = { aao1: Number(s1) || 0, aao2: Number(s2) || 0, jra: Number(sj) || 0 };
      continue;
    }

    const row = {};
    for (let c = 0; c < colIndexToKey.length; c++) {
      const key = colIndexToKey[c];
      row[key] = rawRow[c] !== null && rawRow[c] !== undefined ? String(rawRow[c]) : "";
    }
    rows.push(row);
  }

  // Fill the posted JRA column with the number of JRAs actually posted at each
  // office, derived from the RSACS cadre list (each JRA row carries its office
  // id in the OI column). Values already provided by the Excel are kept as-is.
  const jraPostedCounts = {};
  try {
    const rsacsBuffer = await readFile(rsacsSnapshotPath);
    versionHash.update(rsacsBuffer);
    const rsacsSnapshot = JSON.parse(rsacsBuffer.toString("utf-8"));
    const norm = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const oiHeader = (rsacsSnapshot.headers ?? []).find((header) => norm(header) === "oi");
    const postHeader = (rsacsSnapshot.headers ?? []).find((header) => norm(header) === "post");
    if (oiHeader && postHeader) {
      for (const row of rsacsSnapshot.rows ?? []) {
        const oi = String(row[oiHeader] ?? "").trim();
        if (!oi) continue;
        if (!/\bjra\b|junior accountant/i.test(String(row[postHeader] ?? ""))) continue;
        jraPostedCounts[oi] = (jraPostedCounts[oi] ?? 0) + 1;
      }
    }
  } catch (error) {
    console.warn(`[rebuild-postsanctioned-snapshot] Could not compute posted JRA counts: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (colIndexToKey.includes("posted_jra")) {
    for (const row of rows) {
      const existing = String(row.posted_jra ?? "").trim();
      if (existing) continue;
      const oi = String(row.office_id ?? "").trim();
      row.posted_jra = String(jraPostedCounts[oi] ?? 0);
    }
  }

  // Build searchable rows
  const searchableRows = rows.map((row) => normalizedHeaders.map((h) => (row[h] || "").toLowerCase()).join(" "));

  const snapshot = {
    name: "Post Sanctioned Cadre",
    version: versionHash.digest("hex"),
    headers: normalizedHeaders,
    displayHeaders,
    rows,
    searchableRows,
    totalCounts,
  };

  const serialized = JSON.stringify(snapshot, null, 2) + "\n";
  await mkdir(path.dirname(publicPath), { recursive: true });
  await writeFile(publicPath, serialized);
  const totalPostedJra = Object.values(jraPostedCounts).reduce((sum, count) => sum + count, 0);
  console.log(`[rebuild-postsanctioned-snapshot] Rebuilt ${rows.length} rows. Total counts: AAO I=${totalCounts.aao1}, AAO II=${totalCounts.aao2}, JRA=${totalCounts.jra}. Posted JRA (from RSACS cadre list): ${totalPostedJra} across ${Object.keys(jraPostedCounts).length} offices.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});