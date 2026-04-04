import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { purgeNoOpEditRequests, readFeedbackList } from "@/lib/feedback-store";

export default async function AdminFeedbackPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  await purgeNoOpEditRequests();
  const submissions = await readFeedbackList();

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
            {submissions.map((item) => (
              <li
                key={item.id}
                className={`min-w-0 rounded-lg border p-3 sm:p-4 ${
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
                    {item.createdAt ? new Date(item.createdAt).toLocaleString() : "Unknown time"}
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

                <p className="mb-2 text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">Name:</span> {item.name || "Not provided"}
                </p>

                <p className="mb-2 text-sm text-slate-700 dark:text-slate-300 break-all">
                  <span className="font-semibold">Email:</span>{" "}
                  {item.email ? (
                    <Link className="underline" href={`mailto:${item.email}`}>
                      {item.email}
                    </Link>
                  ) : (
                    "Not provided"
                  )}
                </p>

                <div className="max-w-full overflow-hidden rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                  <p className="whitespace-pre-wrap text-sm leading-5 text-slate-800 break-words [overflow-wrap:anywhere] dark:text-slate-100">
                    {item.message}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
