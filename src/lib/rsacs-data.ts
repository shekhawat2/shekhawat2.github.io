import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { readWorkbookFromPublic } from "@/lib/excel";

export type MergedRsacsData = {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
};

const RSACS_RELATIVE_DIR = "files/rsacs";

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9_]/g, "");
}

export const readWorkbookPaths = cache(async function readWorkbookPaths(): Promise<string[]> {
  const absoluteDir = path.join(process.cwd(), "public", RSACS_RELATIVE_DIR);
  const entries = await fs.readdir(absoluteDir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && /\.(xlsx|xls)$/i.test(entry.name))
    .map((entry) => path.posix.join(RSACS_RELATIVE_DIR, entry.name))
    .sort((a, b) => a.localeCompare(b));
});

async function buildMergedRsacsDataFromWorkbooks(): Promise<MergedRsacsData> {
  const workbookPaths = await readWorkbookPaths();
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

  return {
    name: "Combined RSACS Cadre List",
    headers: mergedHeaders,
    rows: allSheets.flatMap((sheet) =>
      sheet.rows.map((row) =>
        Object.fromEntries(
          mergedHeaders.map((header) => [
            header,
            row[header] !== null && row[header] !== undefined ? String(row[header]) : "",
          ])
        )
      )
    ),
  };
}

// Manual in-memory cache (unstable_cache can't handle 2.7MB dataset)
let cachedData: MergedRsacsData | null = null;
let pendingDataPromise: Promise<MergedRsacsData> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = process.env.NODE_ENV === "development" ? 10 * 1000 : 60 * 60 * 1000;

export const readMergedRsacsData = async (): Promise<MergedRsacsData> => {
  const now = Date.now();
  if (cachedData && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedData;
  }

  if (pendingDataPromise) {
    return pendingDataPromise;
  }

  pendingDataPromise = buildMergedRsacsDataFromWorkbooks()
    .then((data) => {
      cachedData = data;
      cacheTimestamp = Date.now();
      return data;
    })
    .finally(() => {
      pendingDataPromise = null;
    });

  return pendingDataPromise;
};
