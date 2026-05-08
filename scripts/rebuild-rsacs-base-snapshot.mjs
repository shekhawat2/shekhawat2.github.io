#!/usr/bin/env node

/**
 * Rebuild the base RSACS snapshot from workbook source data.
 * This excludes published accepted edits so the live worker can merge them separately.
 */

import { createHash } from "node:crypto";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import XLSX from "xlsx";

const BASE_SNAPSHOT_FILE = path.join(process.cwd(), "data", "rsacs-base-snapshot.json");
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

function findBirthdayHeader(headers) {
  return (
    headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalized === "dob" || normalized === "dateofbirth" || normalized === "birthdate" || normalized === "birth";
    }) ?? null
  );
}

function getBirthdayBucket(value) {
  if (!value) {
    return null;
  }

  const trimmed = String(value).trim();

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

function buildSnapshotIndexes(rows, headers) {
  const searchTokenIndex = new Map();
  const birthdayIndex = new Map();
  const birthdayHeader = findBirthdayHeader(headers);

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const searchable = buildSearchableRow(rows[rowIndex], headers);
    const tokens = new Set(searchable.split(/\s+/).filter(Boolean));

    for (const token of tokens) {
      const current = searchTokenIndex.get(token);
      if (current) {
        current.push(rowIndex);
      } else {
        searchTokenIndex.set(token, [rowIndex]);
      }
    }

    if (birthdayHeader) {
      const bucket = getBirthdayBucket(String(rows[rowIndex][birthdayHeader] ?? ""));
      if (bucket) {
        const current = birthdayIndex.get(bucket);
        if (current) {
          current.push(rowIndex);
        } else {
          birthdayIndex.set(bucket, [rowIndex]);
        }
      }
    }
  }

  return {
    searchTokenIndex: Object.fromEntries(searchTokenIndex),
    birthdayIndex: Object.fromEntries(birthdayIndex),
  };
}

async function readWorkbookPaths() {
  const dir = path.join(process.cwd(), RSACS_RELATIVE_DIR);
  const entries = await readdir(dir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && /\.(xlsx|xls)$/i.test(entry.name))
    .map((entry) => path.join(dir, entry.name))
    .sort((left, right) => left.localeCompare(right));
}

async function buildVersion(workbookPaths) {
  const parts = await Promise.all(
    workbookPaths.map(async (workbookPath) => {
      const fileStat = await stat(workbookPath);
      return `${path.basename(workbookPath)}:${fileStat.size}:${fileStat.mtimeMs}`;
    })
  );

  return createHash("sha1").update(parts.join("|"), "utf8").digest("hex");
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

  return { name: "Combined RSACS Cadre List", headers: mergedHeaders, rows: mergedRows, workbookPaths };
}

async function refreshWorkerCache() {
  const workerUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim();
  const refreshSecret = (process.env.INTERNAL_REFRESH_SECRET || "").trim();

  if (!workerUrl || !refreshSecret) {
    console.log("[rebuild-rsacs-base-snapshot] Skipping worker cache refresh: env vars not configured");
    return;
  }

  try {
    const refreshEndpoint = `${workerUrl.replace(/\/+$/, "")}/internal/rsacs/refresh`;
    const response = await fetch(refreshEndpoint, {
      method: "POST",
      headers: {
        "x-rsacs-refresh-secret": refreshSecret,
        "Accept": "application/json",
      },
    });

    if (!response.ok) {
      console.warn(
        `[rebuild-rsacs-base-snapshot] Worker refresh returned ${response.status}. Data will be fresh on next cache expiration.`
      );
      return;
    }

    const data = await response.json();
    console.log(`[rebuild-rsacs-base-snapshot] ✓ Worker cache refreshed at ${data.at}`);
  } catch (error) {
    console.warn(
      `[rebuild-rsacs-base-snapshot] ⚠ Could not refresh worker cache (${error instanceof Error ? error.message : String(error)}). Data will be fresh on next cache expiration (24h).`
    );
  }
}

async function main() {
  const currentVersion = await buildVersion(await readWorkbookPaths());
  let snapshotWasRebuilt = false;

  // Check if snapshot exists and is up-to-date
  try {
    const existingSnapshot = JSON.parse(await readFile(BASE_SNAPSHOT_FILE, "utf-8"));
    if (existingSnapshot.version === currentVersion) {
      console.log(`[rebuild-rsacs-base-snapshot] Snapshot is up-to-date (version: ${currentVersion}). Skipping rebuild.`);
      return;
    }
  } catch {
    // Snapshot doesn't exist, continue with rebuild
  }

  console.log(`[rebuild-rsacs-base-snapshot] Rebuilding snapshot (new version: ${currentVersion})...`);

  const { name, headers, rows, workbookPaths } = await readWorkbookRows();
  const searchableRows = rows.map((row) => buildSearchableRow(row, headers));
  const indexes = buildSnapshotIndexes(rows, headers);
  const counts = {
    aao1: 0,
    aao2: 0,
    jra: 0,
  };
  const postHeader = headers.find((header) => normalizeHeader(header) === "post") ?? null;

  if (postHeader) {
    for (const row of rows) {
      const postValue = normalizePostValue(String(row[postHeader] ?? ""));
      const key = getCountKey(postValue);
      if (key) {
        counts[key] += 1;
      }
    }
  }

  const snapshot = {
    name,
    version: currentVersion,
    headers,
    rows,
    searchableRows,
    searchTokenIndex: indexes.searchTokenIndex,
    birthdayIndex: indexes.birthdayIndex,
    counts,
  };

  await writeFile(BASE_SNAPSHOT_FILE, JSON.stringify(snapshot, null, 2), "utf-8");
  console.log(`[rebuild-rsacs-base-snapshot] Wrote ${BASE_SNAPSHOT_FILE}`);
  snapshotWasRebuilt = true;

  // Clear worker cache so fresh snapshot is served immediately
  if (snapshotWasRebuilt) {
    await refreshWorkerCache();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});