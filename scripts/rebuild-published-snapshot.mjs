#!/usr/bin/env node

/**
 * Rebuild the published RSACS snapshot from workbook source data and apply all
 * published accepted edits. This runs at build time before the snapshot is
 * synced to public/.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import XLSX from "xlsx";

const PUBLISHED_EDITS_FILE = path.join(process.cwd(), "data", "published-accepted-edits.json");
const PUBLISHED_SNAPSHOT_FILE = path.join(process.cwd(), "data", "published-rsacs-snapshot.json");
const RSACS_RELATIVE_DIR = "public/files/rsacs";

function normalizeCellValue(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function normalizeHeader(header) {
  return String(header ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "");
}

function normalizePostValue(value) {
  return String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

function getCountKey(postValue) {
  if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(postValue)) {
    return "aao1";
  }

  if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(postValue)) {
    return "aao2";
  }

  if (/\bjra\b|junior accountant/.test(postValue)) {
    return "jra";
  }

  return null;
}

function findSerialHeader(headers) {
  return (
    headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalized === "sno" || normalized === "serialno" || normalized === "serialnumber";
    }) ?? null
  );
}

function findLinkHeader(headers) {
  return (
    headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalized === "linkno" || normalized === "linknumber" || normalized === "link";
    }) ?? null
  );
}

function parseBirthdayBucket(value) {
  const trimmed = normalizeCellValue(value);

  if (!trimmed) {
    return null;
  }

  let match = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    const month = Number(match[2]);
    const day = Number(match[3]);
    return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isNaN(parsedDate)) {
    return null;
  }

  const date = new Date(parsedDate);
  return `${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function buildSearchableRow(row, headers) {
  return headers.map((header) => normalizeCellValue(row[header]).toLowerCase()).join(" ");
}

function buildSearchTokenIndex(searchableRows) {
  const searchTokenIndex = {};

  searchableRows.forEach((searchableRow, rowIndex) => {
    const tokens = new Set(searchableRow.split(/\s+/).filter(Boolean));
    for (const token of tokens) {
      if (!searchTokenIndex[token]) {
        searchTokenIndex[token] = [];
      }
      searchTokenIndex[token].push(rowIndex);
    }
  });

  return searchTokenIndex;
}

function buildBirthdayIndex(rows, headers) {
  const birthdayIndex = {};
  const dobHeader = headers.find((header) => normalizeHeader(header) === "dob");
  const nameHeader = headers.find((header) => normalizeHeader(header) === "name");

  if (!dobHeader || !nameHeader) {
    return birthdayIndex;
  }

  for (const row of rows) {
    const dob = normalizeCellValue(row[dobHeader]);
    const name = normalizeCellValue(row[nameHeader]);
    const bucket = parseBirthdayBucket(dob);

    if (!dob || !name || !bucket) {
      continue;
    }

    if (!birthdayIndex[bucket]) {
      birthdayIndex[bucket] = [];
    }

    birthdayIndex[bucket].push({ name, dob });
  }

  return birthdayIndex;
}

async function readWorkbookPaths() {
  const dir = path.join(process.cwd(), RSACS_RELATIVE_DIR);
  const entries = await import("node:fs/promises").then((fs) => fs.readdir(dir, { withFileTypes: true }));
  return entries
    .filter((entry) => entry.isFile() && /\.(xlsx|xls)$/i.test(entry.name))
    .map((entry) => path.join(dir, entry.name))
    .sort((left, right) => left.localeCompare(right));
}

async function readWorkbookRows() {
  const workbookPaths = await readWorkbookPaths();
  const workbookResults = await Promise.all(
    workbookPaths.map(async (workbookPath) => {
      const buffer = await readFile(workbookPath);
      const workbook = XLSX.read(buffer, { type: "buffer" });
      const sheets = workbook.SheetNames.map((sheetName) => {
        const worksheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(worksheet, { defval: "", raw: false });
        const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
        return { headers, rows };
      });

      return { workbookPath, sheets };
    })
  );

  const allSheets = workbookResults.flatMap(({ sheets }) => sheets);
  const mergedHeaders = Array.from(
    new Set(
      allSheets.flatMap((sheet) =>
        sheet.headers
          .map((header) => String(header))
          .filter((header) => normalizeHeader(header) !== "__empty")
      )
    )
  );

  const mergedRows = allSheets.flatMap((sheet) =>
    sheet.rows.map((row) =>
      Object.fromEntries(
        mergedHeaders.map((header) => [
          header,
          row[header] !== null && row[header] !== undefined ? String(row[header]) : "",
        ])
      )
    )
  );

  return { name: "Combined RSACS Cadre List", headers: mergedHeaders, rows: mergedRows };
}

function applyAcceptedEditsToRows(rows, acceptedEdits) {
  const editedRows = rows.map((row) => ({ ...row }));
  const serialHeader = rows.length > 0 ? findSerialHeader(Object.keys(rows[0])) : null;
  const linkHeader = rows.length > 0 ? findLinkHeader(Object.keys(rows[0])) : null;
  const orderedAcceptedEdits = [...acceptedEdits].sort((left, right) => {
    if (left.acceptedAt === right.acceptedAt) {
      return left.id.localeCompare(right.id);
    }

    return left.acceptedAt < right.acceptedAt ? -1 : 1;
  });

  for (const edit of orderedAcceptedEdits) {
    const matchRowEntries = Object.entries(edit.matchRow || {}).map(([key, value]) => [key, normalizeCellValue(value)]);

    let index = editedRows.findIndex((row) =>
      matchRowEntries.every(([key, value]) => normalizeCellValue(row[key]) === value)
    );

    if (index === -1 && linkHeader) {
      const linkNumber = normalizeCellValue(edit.matchRow?.[linkHeader] ?? edit.updatedRow?.[linkHeader]);
      if (linkNumber) {
        index = editedRows.findIndex((row) => normalizeCellValue(row[linkHeader]) === linkNumber);
      }
    }

    if (index === -1) {
      const selectedRowKey = normalizeCellValue(edit.selectedRowKey);
      if (selectedRowKey) {
        const rowIndex = Number(selectedRowKey);
        if (Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < editedRows.length) {
          index = rowIndex;
        }
      }
    }

    if (index === -1 && serialHeader) {
      const serialNumber = normalizeCellValue(edit.serialNumber);
      if (serialNumber) {
        index = editedRows.findIndex((row) => normalizeCellValue(row[serialHeader]) === serialNumber);
      }
    }

    if (index === -1) {
      continue;
    }

    editedRows[index] = {
      ...editedRows[index],
      ...edit.updatedRow,
    };
  }

  return editedRows;
}

function rebuildPublishedEditsWithAppliedRows(publishedEdits, appliedRows, headers) {
  const serialHeader = headers.length > 0 ? findSerialHeader(headers) : null;
  const linkHeader = headers.length > 0 ? findLinkHeader(headers) : null;

  return publishedEdits.map((edit) => {
    let appliedRowIndex = -1;

    // Try exact match on matchRow
    const matchRowEntries = Object.entries(edit.matchRow || {}).map(([key, value]) => [key, normalizeCellValue(value)]);
    appliedRowIndex = appliedRows.findIndex((row) =>
      matchRowEntries.every(([key, value]) => normalizeCellValue(row[key]) === value)
    );

    // Try link number
    if (appliedRowIndex === -1 && linkHeader) {
      const linkNumber = normalizeCellValue(edit.matchRow?.[linkHeader] ?? edit.updatedRow?.[linkHeader]);
      if (linkNumber) {
        appliedRowIndex = appliedRows.findIndex((row) => normalizeCellValue(row[linkHeader]) === linkNumber);
      }
    }

    // Try selectedRowKey
    if (appliedRowIndex === -1) {
      const selectedRowKey = normalizeCellValue(edit.selectedRowKey);
      if (selectedRowKey) {
        const rowIndex = Number(selectedRowKey);
        if (Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < appliedRows.length) {
          appliedRowIndex = rowIndex;
        }
      }
    }

    // Try serial number
    if (appliedRowIndex === -1 && serialHeader) {
      const serialNumber = normalizeCellValue(edit.serialNumber);
      if (serialNumber) {
        appliedRowIndex = appliedRows.findIndex((row) => normalizeCellValue(row[serialHeader]) === serialNumber);
      }
    }

    if (appliedRowIndex === -1) {
      // Could not find the row, return as-is
      return edit;
    }

    // Store the applied row state in the published edit
    return {
      ...edit,
      appliedRow: appliedRows[appliedRowIndex],
    };
  });
}

async function rebuildSnapshot() {
  const [baseSnapshot, editsText, mergedData] = await Promise.all([
    readFile(PUBLISHED_SNAPSHOT_FILE, "utf-8").then((raw) => JSON.parse(raw)).catch(() => null),
    readFile(PUBLISHED_EDITS_FILE, "utf-8").then((raw) => JSON.parse(raw)).catch(() => []),
    readWorkbookRows(),
  ]);

  if (!baseSnapshot || !Array.isArray(baseSnapshot.headers) || !Array.isArray(baseSnapshot.rows)) {
    throw new Error("Published snapshot JSON shape is invalid or missing.");
  }

  const publishedEdits = Array.isArray(editsText) ? editsText : [];
  const mergedRows = applyAcceptedEditsToRows(mergedData.rows, publishedEdits);
  
  // Rebuild published edits with appliedRow field
  const publishedEditsWithApplied = rebuildPublishedEditsWithAppliedRows(publishedEdits, mergedRows, mergedData.headers);
  
  const searchableRows = mergedRows.map((row) => buildSearchableRow(row, mergedData.headers));
  const searchTokenIndex = buildSearchTokenIndex(searchableRows);
  const birthdayIndex = buildBirthdayIndex(mergedRows, mergedData.headers);
  const counts = { aao1: 0, aao2: 0, jra: 0 };
  const postHeader = mergedData.headers.find((header) => normalizeHeader(header) === "post") ?? null;

  if (postHeader) {
    for (const row of mergedRows) {
      const key = getCountKey(normalizePostValue(row[postHeader]));
      if (key) {
        counts[key] += 1;
      }
    }
  }

  const version = publishedEdits.length > 0 ? publishedEdits.map((edit) => edit.id).sort().join("|") : "0";

  const rebuiltSnapshot = {
    name: mergedData.name,
    version,
    headers: mergedData.headers,
    rows: mergedRows,
    searchableRows: undefined,
    searchTokenIndex: undefined,
    birthdayIndex,
    counts,
  };

  // Write updated published edits with appliedRow field
  await writeFile(PUBLISHED_EDITS_FILE, JSON.stringify(publishedEditsWithApplied, null, 2), "utf-8");
  await writeFile(PUBLISHED_SNAPSHOT_FILE, JSON.stringify(rebuiltSnapshot, null, 2), "utf-8");
  console.log(`[rebuild-snapshot] Rebuilt snapshot with ${publishedEdits.length} published edits merged`);
  console.log(`[rebuild-snapshot] Updated published edits with appliedRow field`);
}

rebuildSnapshot().catch((error) => {
  console.error("[rebuild-snapshot] Failed to rebuild snapshot:", error.message);
  process.exitCode = 1;
});

