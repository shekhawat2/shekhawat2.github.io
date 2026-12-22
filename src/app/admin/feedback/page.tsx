import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { purgeNoOpEditRequests, readFeedbackList } from "@/lib/feedback-store";
import { FeedbackItemsClient } from "./FeedbackItemsClient";
import { SnaGrantsRefreshButton } from "./SnaGrantsRefreshButton";

// Enable ISR: revalidate every 5 minutes to reduce serverless invocations
export const revalidate = 300;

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

  const cardStyle = {
    borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 24%, var(--line))',
    backgroundColor: 'var(--surface)',
  };

  return (
    <div className="resource-page sm:p-4">
      <header className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl max-[1024px]:landscape:text-2xl" style={{ color: 'var(--route-accent, var(--accent))' }}>
          Admin Feedback Inbox
        </h1>
        <div className="flex flex-wrap gap-2">
          <SnaGrantsRefreshButton />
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
      </header>

      <section className={`rounded-2xl border p-4 sm:p-5`} style={cardStyle}>
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
          Total submissions: {submissions.length} | Highlighted: {highlightedCount} | Pending edit requests: {pendingEditRequests}
        </p>

        {submissions.length === 0 ? (
          <p className="document-empty">
            No feedback submissions yet.
          </p>
        ) : (
          <FeedbackItemsClient submissions={submissions} />
        )}
      </section>
    </div>
  );
}
