import Link from "next/link";
import SearchableTable from "./SearchableTable";
import BirthdayBanner from "@/components/BirthdayBanner";
import AuthProvider from "@/components/AuthProvider";
import LoginWidget from "@/components/LoginWidget";
import LoginReminder from "@/components/LoginReminder";

const RSACS_RELATIVE_DIR = "files/rsacs";

export default async function SaSJRAListPage() {
  return (
    <article className="w-full max-w-none px-0 py-3">
      <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
        <h1 className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
          RSACS Cadre List
        </h1>
        <p className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-lg font-semibold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:flex-shrink-0">
          (AAO-I, AAO-II, JRA)
        </p>
      </div>
      <p className="mb-1 text-sm text-slate-600 dark:text-slate-400">
        Search and explore the merged Rajasthan Subordinate Accounts Service cadre list sourced from all RSACS workbooks.
      </p>
      <AuthProvider>
        <div className="mb-1 flex flex-row items-center gap-2">
          <p className="text-xs text-slate-600 dark:text-slate-400 flex-shrink-0">
            <span className="font-medium">Source:</span> {RSACS_RELATIVE_DIR}
          </p>

          <div className="flex-1" />

          <div className="flex items-center gap-1 sm:gap-2">
            <LoginWidget />

            <div className="flex-shrink-0">
              <Link
                href="/articles/sas-list/request-edit"
                className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-2 sm:px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
              >
                Request Edit
              </Link>
            </div>
          </div>
        </div>

        <LoginReminder />

        <div className="mb-0.1">
          <BirthdayBanner />
        </div>

        <SearchableTable />
      </AuthProvider>
    </article>
  );
}
