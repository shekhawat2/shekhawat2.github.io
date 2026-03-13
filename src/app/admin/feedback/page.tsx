import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/admin-auth";

type FeedbackRecord = {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  type: "suggestion" | "issue" | "appreciation" | "other";
  message: string;
};

async function getFeedbackSubmissions(): Promise<FeedbackRecord[]> {
  const filePath = path.join(process.cwd(), "data", "feedback-submissions.json");

  try {
    const raw = await readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item) => item && typeof item === "object")
      .map((item) => ({
        id: String(item.id ?? ""),
        createdAt: String(item.createdAt ?? ""),
        name: String(item.name ?? ""),
        email: String(item.email ?? ""),
        type: ["suggestion", "issue", "appreciation", "other"].includes(String(item.type))
          ? (item.type as FeedbackRecord["type"])
          : "other",
        message: String(item.message ?? ""),
      }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  } catch {
    return [];
  }
}

export default async function AdminFeedbackPage() {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    redirect("/admin/login");
  }

  const submissions = await getFeedbackSubmissions();

  return (
    <div className="flex-grow p-8 sm:p-20">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="bg-gradient-to-r from-slate-700 via-slate-500 to-slate-700 bg-clip-text text-3xl font-extrabold text-transparent dark:from-slate-200 dark:via-slate-300 dark:to-slate-200 sm:text-4xl">
          Admin Feedback Inbox
        </h1>
        <form action="/api/admin/logout" method="post">
          <button
            type="submit"
            className="rounded-md border border-slate-400 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Logout
          </button>
        </form>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-100 p-6 shadow-lg shadow-slate-100 dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 dark:shadow-black/30">
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
          Total submissions: {submissions.length}
        </p>

        {submissions.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
            No feedback submissions yet.
          </p>
        ) : (
          <ul className="space-y-4">
            {submissions.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/80"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                    {item.type}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {item.createdAt ? new Date(item.createdAt).toLocaleString() : "Unknown time"}
                  </span>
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

                <p className="whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">
                  {item.message}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
