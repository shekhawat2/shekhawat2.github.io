import Link from "next/link";
import { readAcceptedRsacsSnapshot } from "@/lib/accepted-edits-store";
import RequestEditForm from "./RequestEditForm";

export default async function SasRequestEditPage() {
  const snapshot = await readAcceptedRsacsSnapshot();
  const initialData = snapshot.rows.length > 0
    ? {
        name: snapshot.name || "RSACS Cadre List",
        headers: snapshot.headers || [],
        rows: snapshot.rows,
        totalRows: snapshot.rows.length,
        matchedRows: snapshot.rows.length,
        counts: snapshot.counts || { aao1: 0, aao2: 0, jra: 0 },
      }
    : undefined;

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

      <RequestEditForm initialData={initialData} />
    </article>
  );
}
