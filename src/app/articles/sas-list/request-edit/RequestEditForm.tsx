"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type SheetData = {
  headers: string[];
  rows: Record<string, string>[];
};

type PendingEditRequest = {
  id: string;
  createdAt: string;
  selectedRowKey: string;
  serialNumber: string;
  editedFields: string[];
  originalRow: Record<string, string>;
  updatedRow: Record<string, string>;
};

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export default function RequestEditForm() {
  const [sheet, setSheet] = useState<SheetData | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState("");

  const [selectedRowKey, setSelectedRowKey] = useState("");
  const [rowSearchText, setRowSearchText] = useState("");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [replacePreviousPending, setReplacePreviousPending] = useState(false);
  const [pendingEditRequest, setPendingEditRequest] = useState<PendingEditRequest | null>(null);
  const [pendingRequestLoading, setPendingRequestLoading] = useState(false);
  const [showRowSuggestions, setShowRowSuggestions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Load data from API on mount
  useEffect(() => {
    const loadData = async () => {
      try {
        const response = await fetch("/api/rsacs/rows?all=1");
        if (!response.ok) {
          setDataError("Failed to load RSACS data.");
          return;
        }
        const apiData = await response.json();
        setSheet({
          headers: apiData.headers,
          rows: apiData.rows,
        });
      } catch {
        setDataError("Network error loading data. Please refresh.");
      } finally {
        setLoadingData(false);
      }
    };

    loadData();
  }, []);

  const serialHeader = useMemo(() => {
    if (!sheet) return "";
    return (
      sheet.headers.find((header) => {
        const normalized = normalizeHeader(header);
        return normalized === "sno" || normalized === "serialno" || normalized === "srno";
      }) ?? sheet.headers[0]
    );
  }, [sheet?.headers]);

  const serialOptions = useMemo(() => {
    if (!sheet) return [];
    return sheet.rows.map((row, index) => ({
      key: String(index),
      serial: (row[serialHeader] || "").trim() || `Row ${index + 1}`,
      name: (row[sheet.headers.find((header) => normalizeHeader(header) === "name") ?? ""] || "").trim(),
      linkNo: (row[sheet.headers.find((header) => normalizeHeader(header) === "linkno") ?? ""] || "").trim(),
    }));
  }, [sheet?.rows, sheet?.headers, serialHeader]);

  const rowLabelByKey = useMemo(() => {
    return new Map(
      serialOptions.map((option) => [
        option.key,
        `S.No. ${option.serial} | ${option.name || "No name"} | Link No: ${option.linkNo || "N/A"}`,
      ])
    );
  }, [serialOptions]);

  const filteredRowOptions = useMemo(() => {
    const query = rowSearchText.trim().toLowerCase();
    if (!query) {
      return serialOptions;
    }

    return serialOptions.filter((option) => {
      const label = (rowLabelByKey.get(option.key) ?? "").toLowerCase();
      return label.includes(query);
    });
  }, [rowSearchText, rowLabelByKey, serialOptions]);

  const visibleRowOptions = useMemo(() => {
    return filteredRowOptions.slice(0, 120);
  }, [filteredRowOptions]);

  const selectedRow = useMemo(() => {
    if (!sheet || !selectedRowKey) return null;
    return sheet.rows[Number(selectedRowKey)] ?? null;
  }, [selectedRowKey, sheet?.rows]);

  const currentSerialNumber = useMemo(() => {
    if (!selectedRow || !serialHeader) {
      return "";
    }

    return (selectedRow[serialHeader] || "").trim();
  }, [selectedRow, serialHeader]);

  const refreshPendingRequest = useCallback(async (): Promise<PendingEditRequest | null> => {
    if (!sheet || !selectedRowKey || !selectedRow || !currentSerialNumber) {
      setPendingEditRequest(null);
      setPendingRequestLoading(false);
      return null;
    }

    setPendingRequestLoading(true);
    try {
      const params = new URLSearchParams({
        rowKey: selectedRowKey,
        serialNumber: currentSerialNumber,
      });
      const response = await fetch(`/api/rsacs/pending-edit?${params.toString()}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        setPendingEditRequest(null);
        return null;
      }

      const data = (await response.json()) as { pendingEditRequest?: PendingEditRequest | null };
      const pending = data.pendingEditRequest ?? null;
      setPendingEditRequest(pending);
      return pending;
    } catch {
      setPendingEditRequest(null);
      return null;
    } finally {
      setPendingRequestLoading(false);
    }
  }, [sheet, selectedRowKey, selectedRow, currentSerialNumber]);

  useEffect(() => {
    if (!sheet || !selectedRowKey || !selectedRow || !currentSerialNumber) {
      setPendingEditRequest(null);
      setPendingRequestLoading(false);
      return;
    }

    void refreshPendingRequest();
  }, [sheet, selectedRowKey, selectedRow, currentSerialNumber, refreshPendingRequest]);

  // Separate effect for polling and event listeners to avoid infinite loops
  useEffect(() => {
    if (!sheet || !selectedRowKey || !selectedRow || !currentSerialNumber) {
      return;
    }

    const handleFocus = () => refreshPendingRequest();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshPendingRequest();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    // Poll every 10 seconds independently
    const intervalId = window.setInterval(() => {
      void refreshPendingRequest();
    }, 10000);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [sheet, selectedRowKey, selectedRow, currentSerialNumber, refreshPendingRequest]);

  const applySelectedRow = useCallback(
    (value: string) => {
      setSelectedRowKey(value);
      setError("");
      setSuccess("");
      setReplacePreviousPending(false);
      setPendingEditRequest(null);
      setPendingRequestLoading(false);

      if (!sheet) return;
      const row = sheet.rows[Number(value)];
      if (!row) {
        setFormValues({});
        return;
      }

      const initialValues = Object.fromEntries(
        sheet.headers.map((header) => [header, row[header] ?? ""])
      );
      setFormValues(initialValues);
      setRowSearchText(rowLabelByKey.get(value) ?? "");
      setShowRowSuggestions(false);
    },
    [sheet, rowLabelByKey]
  );

  const handleRowSearchChange = useCallback((value: string) => {
    setRowSearchText(value);
    setShowRowSuggestions(true);

    setSelectedRowKey("");
    setFormValues({});
    setError("");
    setSuccess("");
    setReplacePreviousPending(false);
    setPendingEditRequest(null);
    setPendingRequestLoading(false);
  }, []);

  const handleFieldChange = useCallback(
    (header: string, value: string) => {
      if (normalizeHeader(header) === normalizeHeader(serialHeader)) {
        return;
      }
      setReplacePreviousPending(false);
      setFormValues((prev) => ({ ...prev, [header]: value }));
    },
    [serialHeader]
  );

  const handleSubmit = useCallback(async () => {
    setError("");
    setSuccess("");

    if (!selectedRow || !selectedRowKey || !sheet) {
      setError("Please select a row first.");
      return;
    }

    if (reason.trim().length < 5) {
      setError("Please provide a short reason for this edit request.");
      return;
    }

    const latestPending = await refreshPendingRequest();
    const effectivePending = latestPending ?? pendingEditRequest;
    const baselineRow = effectivePending?.updatedRow ?? selectedRow;
    const changedFields = sheet.headers.filter(
      (header) =>
        (formValues[header] || "").trim().replace(/\s+/g, " ") !==
        (baselineRow[header] || "").trim().replace(/\s+/g, " ")
    );

    if (changedFields.length === 0) {
      setError(
        effectivePending
          ? "No field changes detected compared to the current pending request."
          : "No field changes detected compared to the current row."
      );
      return;
    }

    if (effectivePending && !replacePreviousPending) {
      setError("This row already has a pending edit request. Check the box to replace it.");
      return;
    }

    const originalLines = sheet.headers.map(
      (header) => `- ${header}: ${selectedRow[header] || ""}`
    );
    const editedLines = sheet.headers.map(
      (header) => `- ${header}: ${formValues[header] || ""}`
    );

    const serialNumber = (selectedRow[serialHeader] || "").trim();
    const rowLabel = rowLabelByKey.get(selectedRowKey) ?? `S.No. ${serialNumber}`;
    const structuredPayload = {
      selectedRowKey,
      serialNumber,
      rowLabel,
      reason: reason.trim(),
      originalRow: Object.fromEntries(sheet.headers.map((header) => [header, selectedRow[header] || ""])),
      updatedRow: Object.fromEntries(sheet.headers.map((header) => [header, formValues[header] || ""])),
    };

    const message = [
      "SAS Table Edit Request",
      `Selected Row: ${selectedRowKey}`,
      `Serial Number: ${serialNumber}`,
      `Row Label: ${rowLabel}`,
      "",
      "Original row:",
      ...originalLines,
      "",
      "Requested updated row:",
      ...editedLines,
      "",
      "REQUEST_EDIT_PAYLOAD_START",
      JSON.stringify(structuredPayload),
      "REQUEST_EDIT_PAYLOAD_END",
      "",
      "Reason:",
      reason.trim(),
    ].join("\n");

    setSubmitting(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name.trim() || "SAS Edit Request User",
          email: email.trim(),
          type: "edit-request",
          message,
          replacePrevious: replacePreviousPending,
          website: "",
        }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({ error: "Failed to submit request." }))) as {
          error?: string;
        };

        if (res.status === 409) {
          await refreshPendingRequest();
        }

        setError(data.error ?? "Failed to submit request.");
        return;
      }

      setSuccess("Edit request submitted successfully. Admin can now accept it.");
      setReason("");
      setReplacePreviousPending(false);
      setPendingEditRequest(null);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }, [selectedRow, selectedRowKey, reason, sheet, formValues, name, email, serialHeader, rowLabelByKey, replacePreviousPending, pendingEditRequest, refreshPendingRequest]);

  if (loadingData) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-4 shadow-lg shadow-amber-100 dark:border-amber-900/70 dark:from-amber-950 dark:via-slate-950 dark:to-orange-950 dark:shadow-black/30 sm:p-6">
        <div className="space-y-4">
          <div className="h-10 w-full rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse"></div>
          <div className="h-10 w-full rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse"></div>
          <div className="h-20 w-full rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse"></div>
        </div>
        <p className="mt-4 text-center text-sm text-slate-600 dark:text-slate-400">Loading form...</p>
      </section>
    );
  }

  if (dataError) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4 shadow-sm dark:border-rose-900/70 dark:bg-rose-950/40 sm:p-6">
        <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{dataError}</p>
      </section>
    );
  }

  if (!sheet) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 sm:p-6">
        <p className="text-sm text-slate-600 dark:text-slate-400">No data available.</p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-4 shadow-lg shadow-amber-100 dark:border-amber-900/70 dark:from-amber-950 dark:via-slate-950 dark:to-orange-950 dark:shadow-black/30 sm:p-6">
      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Select Row</span>
          <div className="relative">
            <input
              value={rowSearchText}
              onChange={(e) => handleRowSearchChange(e.target.value)}
              onFocus={() => setShowRowSuggestions(true)}
              onBlur={() => {
                setTimeout(() => {
                  setShowRowSuggestions(false);
                }, 120);
              }}
              autoComplete="off"
              placeholder="Type serial, name, or link no..."
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
            />

            {showRowSuggestions && (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-amber-200 bg-white shadow-lg dark:border-amber-900/70 dark:bg-slate-900">
                {visibleRowOptions.length > 0 ? (
                  <ul>
                    {visibleRowOptions.map((option) => (
                      <li key={option.key}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applySelectedRow(option.key)}
                          className="w-full border-b border-amber-100 px-3 py-2 text-left text-sm text-slate-800 hover:bg-amber-50 last:border-b-0 dark:border-amber-900/40 dark:text-slate-100 dark:hover:bg-amber-950/30"
                        >
                          {rowLabelByKey.get(option.key) ?? ""}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-3 py-2 text-sm text-slate-500 dark:text-slate-400">No matching rows found.</p>
                )}
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Type and pick a suggestion from the dropdown.</p>
        </label>

        <label className="space-y-1">
          <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Your Name (optional)</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
          />
        </label>

        <label className="space-y-1 sm:col-span-2">
          <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Email (optional)</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
          />
        </label>
      </div>

      {!selectedRow ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          Type or choose a row to load fields for editing.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sheet.headers.map((header) => (
              <label key={header} className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  {header}
                </span>
                <input
                  value={formValues[header] ?? ""}
                  onChange={(e) => handleFieldChange(header, e.target.value)}
                  readOnly={normalizeHeader(header) === normalizeHeader(serialHeader)}
                  className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:bg-slate-900 dark:text-slate-100 ${
                    normalizeHeader(header) === normalizeHeader(serialHeader)
                      ? "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      : "border-amber-200 bg-white dark:border-amber-900/70"
                  }`}
                />
                {normalizeHeader(header) === normalizeHeader(serialHeader) && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Locked serial number</span>
                )}
              </label>
            ))}
          </div>

          <label className="space-y-1 block">
            <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Reason for edit</span>
            <textarea
              rows={4}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Describe what is incorrect and why it should be updated..."
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>

          {pendingRequestLoading ? (
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
              Checking for pending edits...
            </div>
          ) : pendingEditRequest ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">A pending edit request already exists for this row.</p>
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                Pending since {pendingEditRequest.createdAt ? new Date(pendingEditRequest.createdAt).toLocaleString() : "unknown time"}
              </p>
              <div className="mt-2 space-y-1 text-xs">
                {pendingEditRequest.editedFields.map((field) => (
                  <p key={field}>
                    <span className="font-semibold">{field}:</span> {pendingEditRequest.updatedRow[field] || ""}
                  </p>
                ))}
              </div>
              <label className="mt-3 flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={replacePreviousPending}
                  onChange={(e) => setReplacePreviousPending(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-400 text-amber-700 focus:ring-amber-500"
                />
                Replace the pending edit request with this one
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="rounded-md bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-70 dark:bg-amber-500 dark:hover:bg-amber-400"
            >
              {submitting ? "Submitting..." : "Submit Edit Request"}
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Admin can review and accept this request.
            </span>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          {success && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
              {success}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
