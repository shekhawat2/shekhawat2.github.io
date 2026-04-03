import fs from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { readWorkbookFromPublic } from "@/lib/excel";
import RequestEditForm from "./RequestEditForm";

export const dynamic = "force-static";

const RSACS_RELATIVE_DIR = "files/rsacs";

async function getRsacsExcelFiles(): Promise<string[]> {
  const absoluteDir = path.join(process.cwd(), "public", RSACS_RELATIVE_DIR);
  const entries = await fs.readdir(absoluteDir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && /\.(xlsx|xls)$/i.test(entry.name))
    .map((entry) => path.posix.join(RSACS_RELATIVE_DIR, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

export default async function SasRequestEditPage() {
  const workbookPaths = await getRsacsExcelFiles();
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

  const mergedSheet = {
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

  return (
    <article className="w-full max-w-none px-0 py-3">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="bg-gradient-to-r from-amber-600 via-orange-500 to-rose-500 bg-clip-text text-2xl font-extrabold text-transparent dark:from-amber-300 dark:via-orange-200 dark:to-rose-300 sm:text-3xl max-[1024px]:landscape:text-2xl">
          Request SAS Row Edit
        </h1>
        <Link
          href="/articles/sas-list"
          className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-amber-950/40"
        >
          Back to SAS List
        </Link>
      </div>

      <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
        Select a serial number, edit row fields, and submit your request. Admin will review and accept valid corrections.
      </p>

      {mergedSheet.rows.length === 0 || mergedSheet.headers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No rows found in the RSACS Excel files.
        </p>
      ) : (
        <RequestEditForm sheet={mergedSheet} />
      )}
    </article>
  );
}
