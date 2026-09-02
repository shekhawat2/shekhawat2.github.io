"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Toast, useToast } from "@/components/Toast";
import { formatDateTime } from "@/lib/time";

type FeedbackItem = {
  id: string;
  type: string;
  status: string;
  highlighted: boolean;
  createdAt?: string;
  name?: string;
  email?: string;
  message: string;
};

interface FeedbackItemsClientProps {
  submissions: FeedbackItem[];
}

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

export function FeedbackItemsClient({ submissions }: FeedbackItemsClientProps) {
  const router = useRouter();
  const { toast, showToast } = useToast();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  type TypeFilter = "all" | "edit-request" | "feedback";
  type CadreFilter = "all" | "jra" | "aao1" | "aao2";
  type StatusFilter = "all" | "accepted" | "pending";

  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [cadreFilter, setCadreFilter] = useState<CadreFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const enrichedItems = useMemo(
    () =>
      submissions.map((item) => {
        const payload = item.type === "edit-request" ? parsePayloadFromMessage(String(item.message ?? "")) : null;
        const post = String(payload?.updatedRow?.Post ?? payload?.originalRow?.Post ?? "").trim();
        let cadre: "jra" | "aao1" | "aao2" | null = null;
        if (/aao\s*[- ]?ii\b|aao\s*[- ]?2\b/i.test(post)) cadre = "aao2";
        else if (/aao\s*[- ]?i\b|aao\s*[- ]?1\b/i.test(post)) cadre = "aao1";
        else if (/\bjra\b|junior accountant/i.test(post)) cadre = "jra";
        return { item, payload, cadre };
      }),
    [submissions]
  );

  const filteredItems = useMemo(
    () =>
      enrichedItems.filter(({ item, cadre }) => {
        if (typeFilter === "edit-request" && item.type !== "edit-request") return false;
        if (typeFilter === "feedback" && item.type === "edit-request") return false;
        if (item.type !== "edit-request") return true;
        if (cadreFilter !== "all" && cadre !== cadreFilter) return false;
        if (statusFilter !== "all" && item.status !== statusFilter) return false;
        return true;
      }),
    [enrichedItems, typeFilter, cadreFilter, statusFilter]
  );

  const chipClass = (active: boolean) =>
    `rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
      active
        ? "border-orange-400 bg-orange-100 text-orange-800 dark:border-orange-500 dark:bg-orange-900/60 dark:text-orange-200"
        : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
    }`;

  const selectType = (value: TypeFilter) => {
    setTypeFilter(value);
    if (value === "feedback") {
      setCadreFilter("all");
      setStatusFilter("all");
    }
  };

  const selectCadre = (value: CadreFilter) => {
    setCadreFilter(value);
    // Cadre/status filters only apply to edit requests, so make them visible
    if (value !== "all" && typeFilter === "feedback") setTypeFilter("edit-request");
  };

  const selectStatus = (value: StatusFilter) => {
    setStatusFilter(value);
    if (value !== "all" && typeFilter === "feedback") setTypeFilter("edit-request");
  };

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

  const handleAccept = async (itemId: string) => {
    setAcceptingId(itemId);
    try {
      const response = await fetch(`/api/admin/feedback/${itemId}/accept`, {
        method: "POST",
      });

      if (!response.ok) {
        let message = "Failed to accept edit";
        try {
          const data = (await response.json()) as { error?: string };
          if (data?.error) message = data.error;
        } catch {
          const errorText = await response.text();
          if (errorText) message = errorText;
        }
        throw new Error(message);
      }

      showToast("Edit accepted successfully", "success");
      // Refresh the page after a short delay to show the toast
      setTimeout(() => {
        router.refresh();
      }, 500);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to accept edit", "error");
    } finally {
      setAcceptingId(null);
    }
  };

  const handleHighlight = async (itemId: string, isHighlighted: boolean) => {
    try {
      const response = await fetch(`/api/admin/feedback/${itemId}/highlight`, {
        method: "POST",
      });

      if (!response.ok) throw new Error("Failed to toggle highlight");
      showToast(isHighlighted ? "Unhighlighted" : "Highlighted", "success");
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to toggle highlight", "error");
    }
  };

  const handleDelete = async (itemId: string) => {
    const confirmed = window.confirm("Delete this submission? This action cannot be undone.");
    if (!confirmed) return;

    try {
      const response = await fetch(`/api/admin/feedback/${itemId}/delete`, {
        method: "POST",
      });

      if (!response.ok) throw new Error("Failed to delete submission");
      showToast("Submission deleted", "success");
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete submission", "error");
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Type
          </span>
          {(
            [
              ["all", `All (${submissions.length})`],
              ["edit-request", `Edit requests (${submissions.filter((s) => s.type === "edit-request").length})`],
              ["feedback", `Suggestions & feedback (${submissions.filter((s) => s.type !== "edit-request").length})`],
            ] as Array<[TypeFilter, string]>
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={typeFilter === value} onClick={() => selectType(value)} className={chipClass(typeFilter === value)}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Cadre
          </span>
          {([["all", "All"], ["jra", "JRA"], ["aao1", "AAO I"], ["aao2", "AAO II"]] as Array<[CadreFilter, string]>).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={cadreFilter === value} onClick={() => selectCadre(value)} className={chipClass(cadreFilter === value)}>
              {label}
            </button>
          ))}
          <span className="ml-2 text-[11px] text-slate-400 dark:text-slate-500">(edit requests only)</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Status
          </span>
          {([["all", "All"], ["pending", "Pending"], ["accepted", "Accepted"]] as Array<[StatusFilter, string]>).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => selectStatus(value)} className={chipClass(statusFilter === value)}>
              {label}
            </button>
          ))}
          <span className="ml-2 text-[11px] text-slate-400 dark:text-slate-500">(edit requests only)</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Showing {filteredItems.length} of {submissions.length} submissions
        </p>
      </div>

      <ul className="space-y-3">
        {filteredItems.map(({ item, payload }) => {
          const preview = (() => {
            if (item.type !== "edit-request" || !payload) return null;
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
                    {item.type === "edit-request" && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-semibold uppercase ${
                          item.status === "accepted"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                        }`}
                      >
                        {item.status}
                      </span>
                    )}
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {item.createdAt ? formatDateTime(item.createdAt) : "Unknown time"}
                </span>
              </div>

              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleHighlight(item.id, item.highlighted)}
                  className="rounded-md border border-amber-400 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-500 dark:text-amber-300 dark:hover:bg-amber-900/40"
                >
                  {item.highlighted ? "Unhighlight" : "Highlight"}
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="rounded-md border border-rose-400 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500 dark:text-rose-300 dark:hover:bg-rose-900/40"
                >
                  Delete
                </button>

                {item.type === "edit-request" && item.status !== "accepted" && (
                  <button
                    type="button"
                    onClick={() => handleAccept(item.id)}
                    disabled={acceptingId !== null}
                    className="rounded-md border border-emerald-400 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-900/40 dark:disabled:border-slate-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
                  >
                    {acceptingId === item.id ? "Accepting..." : "Accept"}
                  </button>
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
                      <div className="w-full text-center rounded px-1 py-0.5 text-xs font-semibold bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300">
                        Edit request preview
                      </div>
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
                            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 w-20 flex-shrink-0">
                              {field}
                            </div>
                            <div className="flex-1 grid grid-cols-2 gap-2 items-center min-w-0">
                              <div className="break-words whitespace-normal [overflow-wrap:anywhere] text-sm text-slate-600 dark:text-slate-400">
                                {preview.originalRow[field] ?? ""}
                              </div>
                              <div
                                className={`text-sm font-semibold ${
                                  changed ? "text-amber-800 dark:text-amber-300" : "text-slate-800 dark:text-slate-100"
                                } break-words whitespace-normal [overflow-wrap:anywhere] text-left`}
                              >
                                {preview.updatedRow[field] ?? ""}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap text-sm leading-5 text-slate-800 break-words [overflow-wrap:anywhere] dark:text-slate-100">
                    {item.message}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {filteredItems.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
          No submissions match the selected filters.
        </p>
      )}
      <Toast toast={toast} />
    </>
  );
}
