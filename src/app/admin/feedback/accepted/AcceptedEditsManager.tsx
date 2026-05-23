"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/lib/time";
import { Toast, useToast } from "@/components/Toast";

type AcceptedEditSummary = {
  id: string;
  acceptedAt: string;
  serialNumber: string;
  rowLabel: string;
  reason: string;
};

type AcceptedEditsManagerProps = {
  acceptedItems: AcceptedEditSummary[];
};

export function AcceptedEditsManager({ acceptedItems }: AcceptedEditsManagerProps) {
  const router = useRouter();
  const { toast, showToast } = useToast();
  const [selectedAcceptedIds, setSelectedAcceptedIds] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<"delete-accepted" | "unaccept" | "export" | null>(null);

  const selectedAcceptedIdSet = new Set(selectedAcceptedIds);
  const allAcceptedSelected = acceptedItems.length > 0 && selectedAcceptedIds.length === acceptedItems.length;

  const updateSelectedAcceptedId = (id: string, checked: boolean) => {
    setSelectedAcceptedIds((current) => {
      if (checked) {
        return current.includes(id) ? current : [...current, id];
      }

      return current.filter((currentId) => currentId !== id);
    });
  };

  const setAllAcceptedSelected = (checked: boolean) => {
    setSelectedAcceptedIds(checked ? acceptedItems.map((item) => item.id) : []);
  };

  const handleExport = async (format: "csv" | "json") => {
    if (busyAction) {
      return;
    }

    setBusyAction("export");
    try {
      const response = await fetch(`/api/admin/feedback/accepted?format=${format}`);
      if (!response.ok) throw new Error("Export failed");
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `accepted-edits-${new Date().toISOString().split("T")[0]}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(anchor);
      showToast(`Exported ${acceptedItems.length} edits as ${format.toUpperCase()}`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to export data", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const deleteAcceptedSelected = async () => {
    if (selectedAcceptedIds.length === 0 || busyAction) return;
    const confirmed = window.confirm(`Delete ${selectedAcceptedIds.length} accepted edit${selectedAcceptedIds.length === 1 ? "" : "s"}? This removes them from the live SAS list.`);
    if (!confirmed) return;

    setBusyAction("delete-accepted");
    try {
      const response = await fetch("/api/admin/feedback/accepted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", scope: "accepted", ids: selectedAcceptedIds }),
      });
      if (!response.ok) throw new Error("Failed to delete accepted edits");
      setSelectedAcceptedIds([]);
      showToast(`Deleted ${selectedAcceptedIds.length} accepted edit${selectedAcceptedIds.length === 1 ? "" : "s"}`, "success");
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete accepted edits", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const unacceptSelected = async () => {
    if (selectedAcceptedIds.length === 0 || busyAction) return;
    const confirmed = window.confirm(
      `Move ${selectedAcceptedIds.length} accepted edit${selectedAcceptedIds.length === 1 ? "" : "s"} back to pending?`
    );
    if (!confirmed) return;

    setBusyAction("unaccept");
    try {
      const response = await fetch("/api/admin/feedback/accepted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unaccept", scope: "accepted", ids: selectedAcceptedIds }),
      });
      if (!response.ok) throw new Error("Failed to move accepted edits to pending");
      setSelectedAcceptedIds([]);
      showToast(`Moved ${selectedAcceptedIds.length} accepted edit${selectedAcceptedIds.length === 1 ? "" : "s"} to pending`, "success");
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to move accepted edits to pending", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const ActionPill = ({
    label,
    tone,
    onClick,
    disabled,
    busyLabel,
    className = "",
  }: {
    label: string;
    tone: "emerald" | "teal" | "rose";
    onClick: () => void;
    disabled: boolean;
    busyLabel?: string;
    className?: string;
  }) => {
    const palette =
      tone === "rose"
        ? "border-rose-500 bg-rose-600 text-white hover:bg-rose-700 dark:border-rose-400 dark:bg-rose-700 dark:hover:bg-rose-600"
        : tone === "teal"
          ? "border-teal-400 bg-teal-50 text-teal-700 hover:bg-teal-100 dark:border-teal-600 dark:bg-teal-950 dark:text-teal-300 dark:hover:bg-teal-900"
          : "border-emerald-400 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900";

    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`h-8 flex items-center justify-center rounded-md border px-3 text-sm font-semibold leading-none disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:border-slate-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 ${palette} ${className}`}
      >
        {busyLabel ?? label}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row">
        <section className="w-full rounded-xl border border-teal-200 bg-white p-4 shadow-sm dark:border-teal-800 dark:bg-slate-900/80">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Accepted Edits</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Accepted edits are applied immediately to the live SAS list. Use the controls below to export or delete accepted edits.</p>
            </div>
            <span className="text-sm text-slate-600 dark:text-slate-400">{acceptedItems.length} items</span>
          </div>

          <div className="mb-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 dark:border-teal-800 dark:bg-teal-950/20">
            <div className="flex flex-col sm:flex-row items-start gap-2">
              <div className="w-full sm:w-auto flex items-center gap-2 justify-start">
                <ActionPill label="Export CSV" tone="emerald" onClick={() => handleExport("csv")} disabled={busyAction !== null} />
                <ActionPill label="Export JSON" tone="teal" onClick={() => handleExport("json")} disabled={busyAction !== null} />
              </div>
              <div className="w-full flex items-center justify-between gap-2 sm:justify-end sm:w-auto">
                <div className="flex items-center gap-2">
                  <label className="h-8 flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    <input type="checkbox" checked={allAcceptedSelected} onChange={(event) => setAllAcceptedSelected(event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900" />
                    <span className="leading-none text-sm">Select all accepted</span>
                  </label>
                  <span className="h-8 flex items-center text-sm text-slate-600 dark:text-slate-400">{selectedAcceptedIds.length} selected</span>
                </div>

                <div className="flex items-center gap-2">
                  <ActionPill label="Move to Pending" tone="teal" onClick={unacceptSelected} disabled={selectedAcceptedIds.length === 0 || busyAction !== null} busyLabel={busyAction === "unaccept" ? "Moving..." : undefined} />
                  <ActionPill label="Delete Accepted" tone="rose" onClick={deleteAcceptedSelected} disabled={selectedAcceptedIds.length === 0 || busyAction !== null} busyLabel={busyAction === "delete-accepted" ? "Deleting..." : undefined} />
                </div>
              </div>
            </div>
          </div>

          {acceptedItems.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">No accepted edits yet.</p>
          ) : (
            <ul className="space-y-4">
              {acceptedItems.map((item) => (
                <li key={item.id} className={`rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-900/80 ${selectedAcceptedIdSet.has(item.id) ? "border-teal-400 dark:border-teal-600" : "border-teal-200 dark:border-teal-700"}`}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                      <input type="checkbox" checked={selectedAcceptedIdSet.has(item.id)} onChange={(event) => updateSelectedAcceptedId(item.id, event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900" />
                      <span className="rounded-full border border-teal-300 bg-teal-50 px-2 py-0.5 text-xs font-semibold uppercase text-teal-700 dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-300">Accepted</span>
                    </label>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{item.acceptedAt ? formatDateTime(item.acceptedAt) : "Unknown time"}</span>
                  </div>

                  <p className="mb-2 text-sm text-slate-700 dark:text-slate-300"><span className="font-semibold">Row:</span> {item.rowLabel || "Not provided"}</p>
                  <p className="mb-2 text-sm text-slate-700 dark:text-slate-300"><span className="font-semibold">Serial:</span> {item.serialNumber || "Not provided"}</p>
                  <p className="mb-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300"><span className="font-semibold">Reason:</span> {item.reason || "Not provided"}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <Toast toast={toast} />
    </div>
  );
}