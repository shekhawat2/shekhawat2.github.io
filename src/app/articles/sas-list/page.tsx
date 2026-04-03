import Link from "next/link";
import { Suspense } from "react";
import SearchableTableBootstrap from "./SearchableTableBootstrap";

export const dynamic = "force-dynamic";

const RSACS_RELATIVE_DIR = "files/rsacs";

export default function SaSJRAListPage() {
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

      <Suspense
        fallback={
          <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-6 text-sm text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-orange-200">
            Loading table...
          </div>
        }
      >
        <SearchableTableBootstrap />
      </Suspense>
    </article>
  );
}
