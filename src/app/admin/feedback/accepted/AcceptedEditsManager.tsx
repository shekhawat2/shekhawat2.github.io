"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/lib/time";

type AcceptedEditSummary = {
  id: string;
  acceptedAt: string;
  serialNumber: string;
  rowLabel: string;
  reason: string;
};

type AcceptedEditsManagerProps = {
  stagedItems: AcceptedEditSummary[];
  publishedItems: AcceptedEditSummary[];
};

export function AcceptedEditsManager({ stagedItems, publishedItems }: AcceptedEditsManagerProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedPublishedIds, setSelectedPublishedIds] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<"publish" | "delete" | "import" | "delete-published" | null>(null);

  const selectedIdSet = new Set(selectedIds);
  const selectedPublishedIdSet = new Set(selectedPublishedIds);
  const allSelected = stagedItems.length > 0 && selectedIds.length === stagedItems.length;
  const allPublishedSelected = publishedItems.length > 0 && selectedPublishedIds.length === publishedItems.length;

  const updateSelectedId = (id: string, checked: boolean) => {
    setSelectedIds((current) => {
      if (checked) {
        return current.includes(id) ? current : [...current, id];
      }

      return current.filter((currentId) => currentId !== id);
    });
  };

  const setAllSelected = (checked: boolean) => {
    setSelectedIds(checked ? stagedItems.map((item) => item.id) : []);
  };

  const updateSelectedPublishedId = (id: string, checked: boolean) => {
    setSelectedPublishedIds((current) => {
      if (checked) {
        return current.includes(id) ? current : [...current, id];
      }

      return current.filter((currentId) => currentId !== id);
    });
  };

  const setAllPublishedSelected = (checked: boolean) => {
    setSelectedPublishedIds(checked ? publishedItems.map((item) => item.id) : []);
  };

  const handlePickFile = () => {
    inputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || busyAction) {
      return;
    }

    setBusyAction("import");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/admin/feedback/accepted", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "Failed to import accepted edits");
      }

      setSelectedIds([]);
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Failed to import accepted edits");
    } finally {
      setBusyAction(null);
      event.target.value = "";
    }
  };

  const handleExport = async (format: "csv" | "json") => {
    if (busyAction) {
      return;
    }

    try {
      const response = await fetch(`/api/admin/feedback/accepted?format=${format}`);
      if (!response.ok) {
        throw new Error("Export failed");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `accepted-edits-${new Date().toISOString().split("T")[0]}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(anchor);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Failed to export data");
    }
  };

  const publishSelected = async () => {
    if (selectedIds.length === 0 || busyAction) {
      return;
    }

    setBusyAction("publish");

    try {
      const response = await fetch("/api/admin/feedback/accepted", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "publish", ids: selectedIds }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "Failed to publish accepted edits");
      }

      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Failed to publish accepted edits");
    } finally {
      setBusyAction(null);
    }
  };

  const deleteSelected = async () => {
    if (selectedIds.length === 0 || busyAction) {
      return;
    }

    const confirmed = window.confirm(`Delete ${selectedIds.length} accepted edit${selectedIds.length === 1 ? "" : "s"}?`);
    if (!confirmed) {
      return;
    }

    setBusyAction("delete");

    try {
      const response = await fetch("/api/admin/feedback/accepted", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "delete", scope: "staged", ids: selectedIds }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "Failed to delete accepted edits");
      }

      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Failed to delete accepted edits");
    } finally {
      setBusyAction(null);
    }
  };

  const deletePublishedSelected = async () => {
    if (selectedPublishedIds.length === 0 || busyAction) {
      return;
    }

    const confirmed = window.confirm(
      `Delete ${selectedPublishedIds.length} published accepted edit${selectedPublishedIds.length === 1 ? "" : "s"}? This removes them from the live SAS list.`
    );

    if (!confirmed) {
      return;
    }

    setBusyAction("delete-published");

    try {
      const response = await fetch("/api/admin/feedback/accepted", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "delete", scope: "published", ids: selectedPublishedIds }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "Failed to delete published accepted edits");
      }

      setSelectedPublishedIds([]);
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Failed to delete published accepted edits");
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
        className={`rounded-md border px-2.5 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:border-slate-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 ${palette} ${className}`}
      >
        {busyLabel ?? label}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row">
        <section className="flex-1 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-800 dark:bg-slate-900/80">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Staged</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Import lands here. Publish moves selected rows to Published.</p>
            </div>
            <span className="text-sm text-slate-600 dark:text-slate-400">{stagedItems.length} items</span>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/20">
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.json,application/json,text/csv,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <ActionPill
                label="Import CSV/JSON"
                tone="teal"
                onClick={handlePickFile}
                disabled={busyAction !== null}
                busyLabel={busyAction === "import" ? "Importing..." : undefined}
              />
              <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(event) => setAllSelected(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-900"
                />
                Select all
              </label>
              <span className="text-slate-600 dark:text-slate-400">{selectedIds.length} selected</span>
              <ActionPill
                label="Publish Selected"
                tone="emerald"
                onClick={publishSelected}
                disabled={selectedIds.length === 0 || busyAction !== null}
                busyLabel={busyAction === "publish" ? "Publishing..." : undefined}
              />
              <ActionPill
                label="Delete Selected"
                tone="rose"
                onClick={deleteSelected}
                disabled={selectedIds.length === 0 || busyAction !== null}
                busyLabel={busyAction === "delete" ? "Deleting..." : undefined}
              />
            </div>
          </div>

          {stagedItems.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
              No accepted edits yet.
            </p>
          ) : (
            <ul className="space-y-4">
              {stagedItems.map((item) => (
                <li
                  key={item.id}
                  className={`rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-900/80 ${selectedIdSet.has(item.id) ? "border-emerald-400 dark:border-emerald-600" : "border-emerald-200 dark:border-emerald-800"}`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={selectedIdSet.has(item.id)}
                        onChange={(event) => updateSelectedId(item.id, event.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-900"
                      />
                      <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold uppercase text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        Accepted
                      </span>
                    </label>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {item.acceptedAt ? formatDateTime(item.acceptedAt) : "Unknown time"}
                    </span>
                  </div>

                  <p className="mb-2 text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Row:</span> {item.rowLabel || "Not provided"}
                  </p>
                  <p className="mb-2 text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Serial:</span> {item.serialNumber || "Not provided"}
                  </p>
                  <p className="mb-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Reason:</span> {item.reason || "Not provided"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex-1 rounded-xl border border-teal-200 bg-white p-4 shadow-sm dark:border-teal-800 dark:bg-slate-900/80">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Published</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Deleting published rows removes them from the live SAS list.</p>
            </div>
            <span className="text-sm text-slate-600 dark:text-slate-400">{publishedItems.length} items</span>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 dark:border-teal-800 dark:bg-teal-950/20">
            <div className="flex flex-wrap items-center gap-2">
              <ActionPill
                label="Export CSV"
                tone="emerald"
                onClick={() => handleExport("csv")}
                disabled={busyAction !== null}
              />
              <ActionPill
                label="Export JSON"
                tone="teal"
                onClick={() => handleExport("json")}
                disabled={busyAction !== null}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={allPublishedSelected}
                  onChange={(event) => setAllPublishedSelected(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900"
                />
                Select all published
              </label>
              <span className="text-sm text-slate-600 dark:text-slate-400">
                {selectedPublishedIds.length} selected
              </span>
            </div>
            <ActionPill
              label="Delete Published"
              tone="rose"
              onClick={deletePublishedSelected}
              disabled={selectedPublishedIds.length === 0 || busyAction !== null}
              busyLabel={busyAction === "delete-published" ? "Deleting..." : undefined}
            />
          </div>

          {publishedItems.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
              No published accepted edits yet.
            </p>
          ) : (
            <ul className="space-y-4">
              {publishedItems.map((item) => (
                <li
                  key={item.id}
                  className={`rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-900/80 ${selectedPublishedIdSet.has(item.id) ? "border-teal-400 dark:border-teal-600" : "border-teal-200 dark:border-teal-700"}`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={selectedPublishedIdSet.has(item.id)}
                        onChange={(event) => updateSelectedPublishedId(item.id, event.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900"
                      />
                      <span className="rounded-full border border-teal-300 bg-teal-50 px-2 py-0.5 text-xs font-semibold uppercase text-teal-700 dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-300">
                        Published
                      </span>
                    </label>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {item.acceptedAt ? formatDateTime(item.acceptedAt) : "Unknown time"}
                    </span>
                  </div>

                  <p className="mb-2 text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Row:</span> {item.rowLabel || "Not provided"}
                  </p>
                  <p className="mb-2 text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Serial:</span> {item.serialNumber || "Not provided"}
                  </p>
                  <p className="mb-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Reason:</span> {item.reason || "Not provided"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}