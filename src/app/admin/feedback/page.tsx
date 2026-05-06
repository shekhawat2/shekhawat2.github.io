import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { purgeNoOpEditRequests, readFeedbackList } from "@/lib/feedback-store";
import { formatDateTime } from "@/lib/time";

// Enable ISR: revalidate every 5 minutes to reduce serverless invocations
export const revalidate = 300;

export default async function AdminFeedbackPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  await purgeNoOpEditRequests();
  const submissions = await readFeedbackList();

  function parsePayloadFromMessage(message: string) {
    const startMarker = "REQUEST_EDIT_PAYLOAD_START";
    const endMarker = "REQUEST_EDIT_PAYLOAD_END";
    const startIndex = message.indexOf(startMarker);
    const endIndex = message.indexOf(endMarker);
    if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) return null;
    const jsonText = message.slice(startIndex + startMarker.length, endIndex).trim();
    try {
      const parsed = JSON.parse(jsonText);
      return parsed as {
        selectedRowKey?: string;
        serialNumber?: string;
        rowLabel?: string;
        reason?: string;
        originalRow?: Record<string, string>;
        updatedRow?: Record<string, string>;
      };
    } catch {
      return null;
    }
  }

  function computeEditedFields(originalRow: Record<string, string>, updatedRow: Record<string, string>) {
    const normalize = (v: string) => String(v ?? "").trim().replace(/\s+/g, " ");
    const keys = new Set([...Object.keys(originalRow ?? {}), ...Object.keys(updatedRow ?? {})]);
    const edited: string[] = [];
    for (const k of keys) {
      if (normalize(originalRow[k] ?? "") !== normalize(updatedRow[k] ?? "")) {
        edited.push(k);
      }
    }
    return edited;
  }

  const highlightedCount = submissions.filter((item) => item.highlighted).length;
  const pendingEditRequests = submissions.filter(
    (item) => item.type === "edit-request" && item.status === "pending"
  ).length;

  return (
    <div className="flex-grow p-2 sm:p-4">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-slate-800 dark:text-slate-100 sm:text-3xl max-[1024px]:landscape:text-2xl">
          Admin Feedback Inbox
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/feedback/accepted"
            className="rounded-md border border-emerald-400 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
          >
            Accepted Edits
          </Link>
          <form action="/api/admin/logout" method="post">
            <button
              type="submit"
              className="rounded-md border border-slate-400 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Logout
            </button>
          </form>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-5">
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
          Total submissions: {submissions.length} | Highlighted: {highlightedCount} | Pending edit requests: {pendingEditRequests}
        </p>

        {submissions.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
            No feedback submissions yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {submissions.map((item) => {
              const preview = (() => {
                if (item.type !== "edit-request") return null;
                const payload = parsePayloadFromMessage(String(item.message ?? ""));
                if (!payload) return null;
                const originalRow = payload.originalRow ?? {};
                const updatedRow = payload.updatedRow ?? {};
                const editedFields = computeEditedFields(originalRow, updatedRow);
                return { originalRow, updatedRow, editedFields, reason: payload.reason ?? "" };
              })();

              const liPadding = item.type === "edit-request" ? "p-2 sm:p-2" : "p-3 sm:p-4";

              return (
              <li
                key={item.id}
                className={`min-w-0 rounded-lg border ${liPadding} ${
                  item.highlighted
                    ? "border-amber-300 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-950/20"
                    : "border-slate-200 bg-slate-50/40 dark:border-slate-700 dark:bg-slate-900/50"
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                      {item.type}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-semibold uppercase ${
                        item.status === "accepted"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                          : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {item.createdAt ? formatDateTime(item.createdAt) : "Unknown time"}
                  </span>
                </div>

                <div className="mb-3 flex flex-wrap gap-2">
                  <form action={`/api/admin/feedback/${item.id}/highlight`} method="post">
                    <button
                      type="submit"
                      className="rounded-md border border-amber-400 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-500 dark:text-amber-300 dark:hover:bg-amber-900/40"
                    >
                      {item.highlighted ? "Unhighlight" : "Highlight"}
                    </button>
                  </form>

                  <form action={`/api/admin/feedback/${item.id}/delete`} method="post">
                    <button
                      type="submit"
                      className="rounded-md border border-rose-400 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500 dark:text-rose-300 dark:hover:bg-rose-900/40"
                    >
                      Delete
                    </button>
                  </form>

                  {item.type === "edit-request" && item.status !== "accepted" && (
                    <form action={`/api/admin/feedback/${item.id}/accept`} method="post">
                      <button
                        type="submit"
                        className="rounded-md border border-emerald-400 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
                      >
                        Accept
                      </button>
                    </form>
                  )}
                </div>

                <p className="mb-1 text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">Name:</span> {item.name || "Not provided"}
                </p>

                <p className="mb-1 text-sm text-slate-700 dark:text-slate-300 break-all">
                  <span className="font-semibold">Email:</span>{" "}
                  {item.email ? (
                    <Link className="underline" href={`mailto:${item.email}`}>
                      {item.email}
                    </Link>
                  ) : (
                    "Not provided"
                  )}
                </p>

                <div className="max-w-full overflow-hidden rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  {preview ? (
                    <div className="text-sm leading-5 text-slate-800 dark:text-slate-100">
                      <div className="mb-0">
                        <div className="w-full text-center rounded px-1 py-0.5 text-xs font-semibold bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300">Edit request preview</div>
                      </div>
                      {preview.reason ? (
                        <div className="mb-1 px-1 py-0.5 text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/40 rounded">
                          <span className="font-semibold">Reason:</span> <span className="ml-1 break-words">{preview.reason}</span>
                        </div>
                      ) : null}
                      <div className="flex flex-col gap-0.5 w-full">
                        <div className="flex items-center gap-2 px-1 py-0.5 text-xs leading-tight bg-indigo-50 dark:bg-indigo-900/20 rounded-md">
                          <div className="w-20 flex-shrink-0"></div>
                          <div className="flex-1 grid grid-cols-2 gap-3">
                            <div className="text-sm text-indigo-700 dark:text-indigo-300 text-left font-medium">Old</div>
                            <div className="text-sm text-indigo-700 dark:text-indigo-300 text-left font-medium">New</div>
                          </div>
                        </div>

                        {Array.from(new Set([...Object.keys(preview.originalRow), ...Object.keys(preview.updatedRow)])).map((field) => {
                          const changed = preview.editedFields.includes(field);
                          return (
                            <div
                              key={field}
                              className={`w-full rounded-md border px-1 py-0.5 flex items-center gap-2 min-w-0 ${
                                changed
                                  ? "border-amber-200 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/20"
                                  : "border-slate-100 bg-white dark:border-slate-700 dark:bg-slate-900/60"
                              }`}
                            >
                              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 w-20 flex-shrink-0">{field}</div>
                              <div className="flex-1 grid grid-cols-2 gap-2 items-center min-w-0">
                                <div className="break-words whitespace-normal [overflow-wrap:anywhere] text-sm text-slate-600 dark:text-slate-400">{preview.originalRow[field] ?? ""}</div>
                                <div className={`text-sm font-semibold ${changed ? "text-amber-800 dark:text-amber-300" : "text-slate-800 dark:text-slate-100"} break-words whitespace-normal [overflow-wrap:anywhere] text-left`}>{preview.updatedRow[field] ?? ""}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap text-sm leading-5 text-slate-800 break-words [overflow-wrap:anywhere] dark:text-slate-100">{item.message}</p>
                  )}
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
