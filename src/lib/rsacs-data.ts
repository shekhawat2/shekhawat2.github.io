import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { readWorkbookFromPublic } from "@/lib/excel";

export type MergedRsacsData = {
  version: string;
  name: string;
  headers: string[];
  rows: Record<string, string>[];
  searchableRows: string[];
  counts: {
    aao1: number;
    aao2: number;
    jra: number;
  };
};

const RSACS_RELATIVE_DIR = "files/rsacs";
const RSACS_DATA_BUILD_VERSION = "2";

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9_]/g, "");
}

function normalizeCell(value: string | null | undefined): string {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function buildRowIdentityKey(row: Record<string, string>, headers: string[]): string {
  return headers.map((header) => `${header}=${normalizeCell(row[header])}`).join("|");
}

export const readWorkbookPaths = cache(async function readWorkbookPaths(): Promise<string[]> {
  const absoluteDir = path.join(process.cwd(), "public", RSACS_RELATIVE_DIR);
  const entries = await fs.readdir(absoluteDir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && /\.(xlsx|xls)$/i.test(entry.name))
    .map((entry) => path.posix.join(RSACS_RELATIVE_DIR, entry.name))
    .sort((a, b) => a.localeCompare(b));
});

async function readWorkbookSourceVersion(workbookPaths: string[]): Promise<string> {
  const parts = await Promise.all(
    workbookPaths.map(async (workbookPath) => {
      const stats = await fs.stat(path.join(process.cwd(), "public", workbookPath));
      return `${path.basename(workbookPath)}:${stats.size}:${stats.mtimeMs}`;
    })
  );

  return parts.join("|");
}

async function buildMergedRsacsDataFromWorkbooks(workbookPaths: string[], version: string): Promise<MergedRsacsData> {
  const workbookResults = await Promise.all(
    workbookPaths.map(async (workbookPath) => ({
      workbookPath,
      sheets: await readWorkbookFromPublic(workbookPath),
    }))
  );

  const allSheets = workbookResults.flatMap(({ sheets }) => sheets);
  const excludedHeaders = new Set(["__empty"]);

  const mergedHeaders = Array.from(
    new Set(
      allSheets.flatMap((sheet) =>
        sheet.headers
          .map((header) => String(header))
          .filter((header) => !excludedHeaders.has(normalizeHeader(header)))
      )
    )
  );

  const mergedRows: Record<string, string>[] = [];
  const seenRowKeys = new Set<string>();

  for (const sheet of allSheets) {
    for (const row of sheet.rows) {
      const normalizedRow = Object.fromEntries(
        mergedHeaders.map((header) => [
          header,
          row[header] !== null && row[header] !== undefined ? String(row[header]) : "",
        ])
      );
      const rowKey = buildRowIdentityKey(normalizedRow, mergedHeaders);
      if (seenRowKeys.has(rowKey)) {
        continue;
      }
      seenRowKeys.add(rowKey);
      mergedRows.push(normalizedRow);
    }
  }

  const searchableRows = mergedRows.map((row) =>
    mergedHeaders.map((header) => (row[header] || "").toLowerCase()).join(" ")
  );

  const postHeader = mergedHeaders.find((header) => normalizeHeader(header) === "post") ?? null;
  const counts = {
    aao1: 0,
    aao2: 0,
    jra: 0,
  };

  if (postHeader) {
    for (const row of mergedRows) {
      const postValue = String(row[postHeader] ?? "").toLowerCase();
      if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(postValue)) {
        counts.aao1 += 1;
      } else if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(postValue)) {
        counts.aao2 += 1;
      } else if (/\bjra\b|junior accountant/.test(postValue)) {
        counts.jra += 1;
      }
    }
  }

  return {
    version: `${RSACS_DATA_BUILD_VERSION}:${version}`,
    name: "Combined RSACS Cadre List",
    headers: mergedHeaders,
    rows: mergedRows,
    searchableRows,
    counts,
  };
}

// Manual in-memory cache (unstable_cache can't handle 2.7MB dataset)
let cachedData: MergedRsacsData | null = null;
let pendingDataPromise: Promise<MergedRsacsData> | null = null;
let cacheTimestamp = 0;
let cachedVersion = "";
const CACHE_TTL_MS = process.env.NODE_ENV === "development" ? 60 * 1000 : 60 * 60 * 1000;

export const readMergedRsacsData = async (): Promise<MergedRsacsData> => {
  const now = Date.now();
  const workbookPaths = await readWorkbookPaths();
  const currentVersion = await readWorkbookSourceVersion(workbookPaths);

  if (cachedData && cachedVersion === currentVersion && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedData;
  }

  if (pendingDataPromise) {
    return pendingDataPromise;
  }

  pendingDataPromise = buildMergedRsacsDataFromWorkbooks(workbookPaths, currentVersion)
    .then((data) => {
      cachedData = data;
      cachedVersion = data.version;
      cacheTimestamp = Date.now();
      return data;
    })
    .finally(() => {
      pendingDataPromise = null;
    });

  return pendingDataPromise;
};
