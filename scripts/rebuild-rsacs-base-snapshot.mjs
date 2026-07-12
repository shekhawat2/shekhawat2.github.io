#!/usr/bin/env node

/** Rebuild the deployed RSACS snapshot from the Excel workbooks. */
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import XLSX from "xlsx";

const workbookDir = path.join(process.cwd(), "public", "files", "rsacs");
const dataPath = path.join(process.cwd(), "data", "rsacs-base-snapshot.json");
const publicPath = path.join(process.cwd(), "public", "rsacs", "rsacs-base-snapshot.json");

const normalizeHeader = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "");
const normalizePost = (value) => String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();

function getCountKey(post) {
  if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(post)) return "aao1";
  if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(post)) return "aao2";
  if (/\bjra\b|junior accountant/.test(post)) return "jra";
  return null;
}

function birthdayBucket(value) {
  const match = String(value ?? "").trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.]\d{2,4}$/);
  return match ? `${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}` : null;
}

function buildIndexes(rows, headers) {
  const searchTokenIndex = new Map();
  const birthdayIndex = new Map();
  const dobHeader = headers.find((header) => ["dob", "dateofbirth", "birthdate", "birth"].includes(normalizeHeader(header)));

  rows.forEach((row, index) => {
    const searchable = headers.map((header) => String(row[header] ?? "").toLowerCase()).join(" ");
    for (const token of new Set(searchable.split(/\s+/).filter(Boolean))) {
      const entries = searchTokenIndex.get(token) ?? [];
      entries.push(index);
      searchTokenIndex.set(token, entries);
    }
    const bucket = dobHeader ? birthdayBucket(row[dobHeader]) : null;
    if (bucket) {
      const entries = birthdayIndex.get(bucket) ?? [];
      entries.push(index);
      birthdayIndex.set(bucket, entries);
    }
  });

  return { searchTokenIndex: Object.fromEntries(searchTokenIndex), birthdayIndex: Object.fromEntries(birthdayIndex) };
}

async function main() {
  const workbookPaths = (await readdir(workbookDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && /\.xlsx?$/i.test(entry.name))
    .map((entry) => path.join(workbookDir, entry.name))
    .sort((left, right) => left.localeCompare(right));

  if (workbookPaths.length === 0) throw new Error(`No Excel workbooks found in ${workbookDir}`);

  const sheets = [];
  const versionHash = createHash("sha1");
  for (const workbookPath of workbookPaths) {
    const buffer = await readFile(workbookPath);
    versionHash.update(path.basename(workbookPath)).update(buffer);
    const workbook = XLSX.read(buffer, { type: "buffer" });
    for (const sheetName of workbook.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "", raw: false });
      sheets.push({ headers: Array.from(new Set(rows.flatMap((row) => Object.keys(row)))), rows });
    }
  }

  const headers = Array.from(new Set(sheets.flatMap((sheet) => sheet.headers).filter((header) => normalizeHeader(header) !== "__empty")));
  const rows = sheets.flatMap((sheet) => sheet.rows.map((row) => Object.fromEntries(headers.map((header) => [header, row[header] == null ? "" : String(row[header])]))));
  const postHeader = headers.find((header) => normalizeHeader(header) === "post");
  const counts = { aao1: 0, aao2: 0, jra: 0 };
  if (postHeader) for (const row of rows) {
    const key = getCountKey(normalizePost(row[postHeader]));
    if (key) counts[key] += 1;
  }

  const indexes = buildIndexes(rows, headers);
  const snapshot = {
    name: "Combined RSACS Cadre List",
    version: versionHash.digest("hex"),
    headers,
    rows,
    searchableRows: rows.map((row) => headers.map((header) => String(row[header] ?? "").toLowerCase()).join(" ")),
    searchTokenIndex: indexes.searchTokenIndex,
    birthdayIndex: indexes.birthdayIndex,
    counts,
  };
  const serialized = `${JSON.stringify(snapshot, null, 2)}\n`;
  await mkdir(path.dirname(publicPath), { recursive: true });
  await Promise.all([writeFile(dataPath, serialized), writeFile(publicPath, serialized)]);
  console.log(`[rebuild-rsacs-base-snapshot] Rebuilt ${rows.length} rows from ${workbookPaths.length} workbooks.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
