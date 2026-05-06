import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readAcceptedEditsList, readPublishedAcceptedEditsList } from "@/lib/accepted-edits-store";
import { AcceptedEditsManager } from "./AcceptedEditsManager";

// Enable ISR: revalidate every 5 minutes to reduce serverless invocations
export const revalidate = 300;

export default async function AcceptedEditsPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  const [acceptedEdits, publishedAcceptedEdits] = await Promise.all([
    readAcceptedEditsList(),
    readPublishedAcceptedEditsList(),
  ]);

  const acceptedEditSummaries = acceptedEdits.map((item) => ({
    id: item.id,
    acceptedAt: item.acceptedAt,
    serialNumber: item.serialNumber,
    rowLabel: item.rowLabel,
    reason: item.reason,
  }));

  const publishedEditSummaries = publishedAcceptedEdits.map((item) => ({
    id: item.id,
    acceptedAt: item.acceptedAt,
    serialNumber: item.serialNumber,
    rowLabel: item.rowLabel,
    reason: item.reason,
  }));

  return (
    <div className="flex-grow p-2">
      <div className="mb-8 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <h1 className="bg-gradient-to-r from-emerald-700 via-teal-600 to-emerald-700 bg-clip-text text-3xl font-extrabold text-transparent dark:from-emerald-200 dark:via-teal-300 dark:to-emerald-200 sm:text-4xl max-[1024px]:landscape:text-3xl">
          Accepted Edits Sheet
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/feedback"
            className="rounded-md border border-slate-400 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Back to Inbox
          </Link>
        </div>
      </div>

      <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-6 shadow-lg shadow-emerald-100 dark:border-emerald-900/70 dark:from-emerald-950 dark:via-slate-950 dark:to-teal-950 dark:shadow-black/30">
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
          These accepted edit requests are staged here. Select rows to publish them to the live SAS list or delete them from the staged batch.
        </p>

        <AcceptedEditsManager stagedItems={acceptedEditSummaries} publishedItems={publishedEditSummaries} />
      </section>
    </div>
  );
}
