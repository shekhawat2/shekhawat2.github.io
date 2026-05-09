import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { purgeNoOpEditRequests, readFeedbackList } from "@/lib/feedback-store";
import { formatDateTime } from "@/lib/time";
import { FeedbackItemsClient } from "./FeedbackItemsClient";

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
          <FeedbackItemsClient
            submissions={submissions}
            parsePayloadFromMessage={parsePayloadFromMessage}
            formatDateTime={formatDateTime}
          />
        )}
      </section>
    </div>
  );
}
