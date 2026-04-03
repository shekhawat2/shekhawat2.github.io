import fs from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { readWorkbookFromPublic } from "@/lib/excel";
import { applyAcceptedEditsToRows, readAcceptedEditsList } from "@/lib/accepted-edits-store";
import SearchableTable from "./SearchableTable";

export const dynamic = "force-dynamic";

const RSACS_RELATIVE_DIR = "files/rsacs";

async function getRsacsExcelFiles(): Promise<string[]> {
  const absoluteDir = path.join(process.cwd(), "public", RSACS_RELATIVE_DIR);
  const entries = await fs.readdir(absoluteDir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && /\.(xlsx|xls)$/i.test(entry.name))
    .map((entry) => path.posix.join(RSACS_RELATIVE_DIR, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

export default async function SaSJRAListPage() {
  const workbookPaths = await getRsacsExcelFiles();
  const acceptedEdits = await readAcceptedEditsList();
  const workbookResults = await Promise.all(
    workbookPaths.map(async (workbookPath) => ({
      workbookPath,
      sheets: await readWorkbookFromPublic(workbookPath),
    }))
  );

  const allSheets = workbookResults.flatMap(({ sheets }) => sheets);
  const normalizeHeader = (header: string) => header.toLowerCase().replace(/[^a-z0-9_]/g, "");
  const EXCLUDED_HEADERS = new Set(["__empty"]);

  const mergedHeaders = Array.from(
    new Set(
      allSheets.flatMap((sheet) =>
        sheet.headers
          .map((header) => String(header))
          .filter((header) => !EXCLUDED_HEADERS.has(normalizeHeader(header)))
      )
    )
  );

  // Ensure data is JSON serializable and align all rows to the same merged headers.
  const mergedSheet = {
    name: "Combined RSACS Cadre List",
    headers: mergedHeaders,
    rows: applyAcceptedEditsToRows(
      allSheets.flatMap((sheet) =>
      sheet.rows.map((row) =>
        Object.fromEntries(
          mergedHeaders.map((header) => [
            header,
            row[header] !== null && row[header] !== undefined ? String(row[header]) : "",
          ])
        )
      )),
      acceptedEdits
    ),
  };

  return (
    <article className="w-full max-w-none px-0 py-3">
      <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
        <h1 className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
          RSACS Cadre List
        </h1>
        <p className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-lg font-semibold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:flex-shrink-0">
          (AAO-I, AAO-II, JRA)
        </p>
      </div>
      <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">
        Search and explore the merged Rajasthan Subordinate Accounts Service cadre list sourced from all RSACS workbooks.
      </p>
      <div className="mb-3 flex flex-row items-center justify-between gap-2">
        <p className="inline-flex max-w-full items-center rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-medium text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/60 dark:text-orange-200">
          <span className="mr-2 text-orange-500 dark:text-orange-300">Source folder:</span>
          <span className="break-all">{RSACS_RELATIVE_DIR}</span>
        </p>
        <Link
          href="/articles/sas-list/request-edit"
          className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
        >
          Request Edit
        </Link>
      </div>

      {workbookPaths.length > 0 && (
        <p className="mb-4 text-xs text-slate-600 dark:text-slate-400">
          Files: {workbookPaths.map((file) => path.basename(file)).join(", ")}
        </p>
      )}

      {mergedSheet.rows.length === 0 || mergedSheet.headers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No sheets found in the RSACS Excel files.
        </p>
      ) : (
        <SearchableTable sheet={mergedSheet} />
      )}
    </article>
  );
}