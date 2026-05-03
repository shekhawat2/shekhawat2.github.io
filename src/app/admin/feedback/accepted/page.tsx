import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readAcceptedEditsList } from "@/lib/accepted-edits-store";
import { formatDateTime } from "@/lib/time";
import { ExportButtons } from "./ExportButtons";

export default async function AcceptedEditsPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  const acceptedEdits = await readAcceptedEditsList();

  return (
    <div className="flex-grow p-2">
      <div className="mb-8 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <h1 className="bg-gradient-to-r from-emerald-700 via-teal-600 to-emerald-700 bg-clip-text text-3xl font-extrabold text-transparent dark:from-emerald-200 dark:via-teal-300 dark:to-emerald-200 sm:text-4xl max-[1024px]:landscape:text-3xl">
          Accepted Edits Sheet
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <form action="/api/admin/feedback/accepted/publish" method="post">
            <button
              type="submit"
              className="rounded-md border border-emerald-500 bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 dark:border-emerald-400 dark:bg-emerald-700 dark:hover:bg-emerald-600 dark:disabled:border-slate-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
              disabled={acceptedEdits.length === 0}
            >
              Publish to SAS List
            </button>
          </form>
          <ExportButtons />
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
          These accepted edit requests are staged here. Use publish to push the current batch to the live SAS list.
        </p>

        {acceptedEdits.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
            No accepted edits yet.
          </p>
        ) : (
          <ul className="space-y-4">
            {acceptedEdits.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-800 dark:bg-slate-900/80"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold uppercase text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    Accepted
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {item.acceptedAt ? formatDateTime(item.acceptedAt) : "Unknown time"}
                    </span>
                    <form action={`/api/admin/feedback/accepted/${item.id}/delete`} method="post">
                      <button
                        type="submit"
                        className="rounded-md border border-rose-500 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-400 dark:text-rose-300 dark:hover:bg-rose-900/40"
                      >
                        Delete
                      </button>
                    </form>
                  </div>
                </div>

                <p className="mb-2 text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">Row:</span> {item.rowLabel || "Not provided"}
                </p>
                <p className="mb-2 text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">Serial:</span> {item.serialNumber || "Not provided"}
                </p>
                <p className="mb-2 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                  <span className="font-semibold">Reason:</span> {item.reason || "Not provided"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
