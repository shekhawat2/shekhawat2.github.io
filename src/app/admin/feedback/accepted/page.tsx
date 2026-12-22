import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readAcceptedEditsList } from "@/lib/accepted-edits-store";
import { AcceptedEditsManager } from "./AcceptedEditsManager";

// Enable ISR: revalidate every 5 minutes to reduce serverless invocations
export const revalidate = 300;

export default async function AcceptedEditsPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  const acceptedEdits = await readAcceptedEditsList();
  const sortedAcceptedEdits = [...acceptedEdits].sort((a, b) => {
    if (a.acceptedAt === b.acceptedAt) {
      return b.id.localeCompare(a.id);
    }

    return a.acceptedAt < b.acceptedAt ? 1 : -1;
  });

  const acceptedEditSummaries = sortedAcceptedEdits.map((item) => ({
    id: item.id,
    acceptedAt: item.acceptedAt,
    serialNumber: item.serialNumber,
    rowLabel: item.rowLabel,
    reason: item.reason,
  }));

  const cardStyle = {
    borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 24%, var(--line))',
    backgroundColor: 'var(--surface)',
  };

  return (
    <div className="resource-page sm:p-4">
      <header className="mb-8 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <h1 className="text-3xl font-extrabold sm:text-4xl max-[1024px]:landscape:text-3xl" style={{ color: 'var(--route-accent, var(--accent))' }}>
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
      </header>

      <section className={`rounded-2xl border p-4 sm:p-6`} style={cardStyle}>
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
          Accepted edits are applied immediately when accepted. Use the controls below to manage accepted edits.
        </p>

        <AcceptedEditsManager acceptedItems={acceptedEditSummaries} />
      </section>
    </div>
  );
}
