import Link from "next/link";
import SearchableTable from "./SearchableTable";
import { applyAcceptedEditsToRows, readAcceptedEditsList } from "@/lib/accepted-edits-store";
import { readMergedRsacsData } from "@/lib/rsacs-data";

export const dynamic = "force-dynamic";

const RSACS_RELATIVE_DIR = "files/rsacs";
const INITIAL_ROWS_LIMIT = 24;

type RsacsCounts = {
  aao1: number;
  aao2: number;
  jra: number;
};

function normalizePostValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function getCountKey(postValue: string): keyof RsacsCounts | null {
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

export default async function SaSJRAListPage() {
  const [mergedSheet, acceptedEdits] = await Promise.all([
    readMergedRsacsData(),
    readAcceptedEditsList(),
  ]);

  const rows =
    acceptedEdits.length === 0
      ? mergedSheet.rows
      : applyAcceptedEditsToRows(mergedSheet.rows, acceptedEdits);

  const postHeader =
    mergedSheet.headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post") ?? null;

  const counts: RsacsCounts =
    acceptedEdits.length === 0
      ? mergedSheet.counts
      : { aao1: 0, aao2: 0, jra: 0 };

  if (acceptedEdits.length > 0 && postHeader) {
    for (const row of rows) {
      const postValue = normalizePostValue(row[postHeader] || "");
      const key = getCountKey(postValue);
      if (key) {
        counts[key] += 1;
      }
    }
  }

  const initialRows = rows.slice(0, INITIAL_ROWS_LIMIT);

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
        <p className="text-xs text-slate-600 dark:text-slate-400">
          <span className="font-medium">Source:</span> {RSACS_RELATIVE_DIR}
        </p>
        <Link
          href="/articles/sas-list/request-edit"
          className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
        >
          Request Edit
        </Link>
      </div>

      <SearchableTable
        initialData={{
          name: mergedSheet.name,
          headers: mergedSheet.headers,
          rows: initialRows,
          totalRows: rows.length,
          matchedRows: rows.length,
          counts,
        }}
      />
    </article>
  );
}
