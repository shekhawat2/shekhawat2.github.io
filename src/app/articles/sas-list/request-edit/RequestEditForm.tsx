"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  buildRsacsRowsApiUrl,
  fetchRsacsAllRows,
  getRsacsClientCache,
  subscribeToRsacsClientCache,
} from "@/lib/rsacs-client";
import { formatDateTime, formatTime } from "@/lib/time";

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

function placeholderFor(header: string) {
  const n = normalizeHeader(header);
  const map: Record<string, string> = {
    dob: "Date of birth",
    dateofbirth: "Date of birth",
    birthdate: "Date of birth",
    birth: "Date of birth",
    mobile: "Mobile number",
    mobileno: "Mobile number",
    mobilenumber: "Mobile number",
    phone: "Mobile number",
    contact: "Mobile number",
    linkno: "Link No",
    linknumber: "Link No",
    sno: "Serial No.",
    serialno: "Serial No.",
    srno: "Serial No.",
    name: "Name",
    presentposting: "Present posting",
    joiningatpresentposting: "Joining at present posting",
    post: "Post",
    email: "Email",
  };

  if (map[n]) return map[n];

  // Fallback: title-case the header string
  return header
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.substr(1).toLowerCase());
}

function isPresentPostingHeader(header: string): boolean {
  const normalized = normalizeHeader(header);
  return (
    normalized === "presentposting" ||
    normalized === "present" ||
    normalized === "posting" ||
    normalized === "present_posting"
  );
}

function normalizeOfficeValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export default function RequestEditForm({ initialData }: { initialData?: SheetData }) {
  const [loadedSheet, setSheet] = useState<SheetData | null>(initialData ?? null);
  const cachedClientData = useSyncExternalStore(subscribeToRsacsClientCache, getRsacsClientCache, () => null);
  const cachedSheet = useMemo(
    () => cachedClientData ? { headers: cachedClientData.headers, rows: cachedClientData.rows } : null,
    [cachedClientData]
  );
  const sheet = loadedSheet ?? cachedSheet;
  const updateSheet = useCallback((updater: (current: SheetData | null) => SheetData | null) => {
    setSheet((current) => updater(current ?? cachedSheet));
  }, [cachedSheet]);
  const [isLoadingData, setLoadingData] = useState(!initialData);
  const loadingData = !sheet && isLoadingData;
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
  const [lastPendingCheckTime, setLastPendingCheckTime] = useState<number | null>(null);
  const [showRowSuggestions, setShowRowSuggestions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showPostingSuggestions, setShowPostingSuggestions] = useState(false);
  const [postingOptions, setPostingOptions] = useState<string[]>([]);
  const [postingOptionsLoading, setPostingOptionsLoading] = useState(false);
  const [postingOptionsError, setPostingOptionsError] = useState("");

  const pendingCheckAbortControllerRef = useRef<AbortController | null>(null);
  const hasCheckedPendingRef = useRef(false);
  const pendingCheckRequestSeqRef = useRef(0);
  const lastSelectedRowSyncSeqRef = useRef(0);
  const previousPendingEditRef = useRef<PendingEditRequest | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const postingFetchStartedRef = useRef(false);
  const [toast, setToast] = useState<{ message: string; type: 'cloudflare' | 'fallback' } | null>(null);

  const resetPendingState = useCallback(() => {
    setReplacePreviousPending(false);
    setPendingEditRequest(null);
    setPendingRequestLoading(false);
    setLastPendingCheckTime(null);
    hasCheckedPendingRef.current = false;
  }, []);

  const showToast = useCallback((source: 'cloudflare' | 'fallback') => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    
    const message = source === 'cloudflare' 
      ? '☁️ Using Cloudflare Worker' 
      : '📍 Using Vercel (Fallback)';
    
    setToast({ message, type: source });
    
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const getCurrentRsacsVersion = useCallback(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("rsacs_data_version") || "";
    } catch {
      return "";
    }
  }, []);

  // Load data from API on mount
  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        const apiData = await fetchRsacsAllRows();
        if (cancelled) return;
        setSheet({ headers: apiData.headers, rows: apiData.rows });
        showToast("cloudflare");
      } catch {
        if (cancelled) return;
        setDataError("Network error loading data. Please refresh.");
      } finally {
        if (!cancelled) {
          setLoadingData(false);
        }
      }
    };

    try {
      const cached = getRsacsClientCache();
      const currentVersion = getCurrentRsacsVersion();
      const cachedVersion = cached?.version || "";
      const hasFreshCachedSnapshot = Boolean(cached && cachedVersion && currentVersion && cachedVersion === currentVersion);
      if (cached && hasFreshCachedSnapshot) {
        if (!cached.isPartial) {
          void (async () => {
            try {
              const previousVersion = getCurrentRsacsVersion();
              const apiData = await fetchRsacsAllRows();
              if (cancelled) return;
              const nextVersion = getCurrentRsacsVersion();
              if (nextVersion && previousVersion !== nextVersion) {
                setSheet({ headers: apiData.headers, rows: apiData.rows });
              }
            } catch {}
          })();
        }

        return () => {
          cancelled = true;
        };
      }
    } catch {}

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [getCurrentRsacsVersion, showToast]);

  // Load the office/department list from the Post Sanctioned Cadre snapshot.
  useEffect(() => {
    if (postingFetchStartedRef.current) {
      return;
    }
    postingFetchStartedRef.current = true;

    let cancelled = false;
    setPostingOptionsLoading(true);

    void (async () => {
      try {
        const response = await fetch("/postsanctioned/postsanctioned-snapshot.json", {
          cache: "force-cache",
        });
        if (!response.ok) {
          throw new Error(`Failed to load post sanctioned offices (${response.status}).`);
        }
        const data = (await response.json()) as {
          rows: Record<string, string>[];
        };
        if (cancelled) {
          return;
        }

        const seen = new Set<string>();
        const options: string[] = [];

        for (const row of data.rows ?? []) {
          const value = (row.office || "").trim();
          if (!value) {
            continue;
          }

          const key = normalizeOfficeValue(value);
          if (seen.has(key)) {
            continue;
          }

          seen.add(key);
          options.push(value);
        }

        options.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
        setPostingOptions(options);
        setPostingOptionsError("");
      } catch (error) {
        if (!cancelled) {
          setPostingOptionsError(error instanceof Error ? error.message : "Failed to load the post sanctioned office list.");
        }
      } finally {
        if (!cancelled) {
          setPostingOptionsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const serialHeader = useMemo(() => {
    if (!sheet) return "";
    return (
      sheet.headers.find((header) => {
        const normalized = normalizeHeader(header);
        return normalized === "sno" || normalized === "serialno" || normalized === "srno";
      }) ?? sheet.headers[0]
    );
  }, [sheet]);

  const nameHeader = useMemo(
    () => sheet?.headers.find((header) => normalizeHeader(header) === "name") ?? "",
    [sheet]
  );

  const linkNoHeader = useMemo(
    () => sheet?.headers.find((header) => normalizeHeader(header) === "linkno") ?? "",
    [sheet]
  );
  const presentPostingHeader = useMemo(
    () => sheet?.headers.find((header) => isPresentPostingHeader(header)) ?? "",
    [sheet]
  );

  const serialOptions = useMemo(() => {
    if (!sheet) return [];
    return sheet.rows.map((row, index) => ({
      key: String(index),
      serial: (row[serialHeader] || "").trim() || `Row ${index + 1}`,
      name: (row[nameHeader] || "").trim(),
      linkNo: (row[linkNoHeader] || "").trim(),
    }));
  }, [sheet, serialHeader, nameHeader, linkNoHeader]);

  const rowLabelByKey = useMemo(() => {
    return new Map(
      serialOptions.map((option) => [
        option.key,
        `S.No. ${option.serial} | ${option.name || "No name"} | Link No: ${option.linkNo || "N/A"}`,
      ])
    );
  }, [serialOptions]);

  const searchableRows = useMemo(() => {
    if (!sheet) return [];

    return sheet.rows.map((row) =>
      sheet.headers.map((header) => String(row[header] || "").toLowerCase()).join(" ")
    );
  }, [sheet]);

  const normalizedPostingOptions = useMemo(() => {
    const set = new Set<string>();
    for (const option of postingOptions) {
      set.add(normalizeOfficeValue(option));
    }

    return set;
  }, [postingOptions]);

  const visiblePostingOptions = useMemo(() => {
    const query = (formValues[presentPostingHeader] ?? "").toLowerCase();
    const tokens = query.split(/\s+/).filter(Boolean);

    const filtered = tokens.length
      ? postingOptions.filter((option) => {
          const optionLower = option.toLowerCase();
          return tokens.every((token) => optionLower.includes(token));
        })
      : postingOptions;

    return filtered;
  }, [postingOptions, formValues, presentPostingHeader]);

  const filteredRowOptions = useMemo(() => {
    const query = rowSearchText.trim().toLowerCase();
    if (!query) return serialOptions;

    // Match against all fields, same as the SAS list search behavior.
    const tokens = query.split(/\s+/).filter(Boolean);

    return serialOptions.filter((option) => {
      const rowIndex = Number(option.key);
      const searchable = searchableRows[rowIndex] ?? "";
      const label = (rowLabelByKey.get(option.key) ?? "").toLowerCase();

      return tokens.every((token) => searchable.includes(token) || label.includes(token));
    });
  }, [rowSearchText, rowLabelByKey, searchableRows, serialOptions]);

  const visibleRowOptions = useMemo(() => {
    return filteredRowOptions.slice(0, 120);
  }, [filteredRowOptions]);

  const selectedRow = useMemo(() => {
    if (!sheet || !selectedRowKey) return null;
    return sheet.rows[Number(selectedRowKey)] ?? null;
  }, [selectedRowKey, sheet]);

  const currentSerialNumber = useMemo(() => {
    if (!selectedRow || !serialHeader) {
      return "";
    }

    return (selectedRow[serialHeader] || "").trim();
  }, [selectedRow, serialHeader]);

  const fetchPendingRequestSnapshot = useCallback(async (): Promise<{
    requestSeq: number;
    pending: PendingEditRequest | null;
  } | undefined> => {
    if (!sheet || !selectedRowKey || !currentSerialNumber) {
      return undefined;
    }

    // Cancel any previous in-flight request
    if (pendingCheckAbortControllerRef.current) {
      pendingCheckAbortControllerRef.current.abort();
    }

    const abortController = new AbortController();
    pendingCheckAbortControllerRef.current = abortController;
    const requestSeq = ++pendingCheckRequestSeqRef.current;

    try {
      const params = new URLSearchParams({
        rowKey: selectedRowKey,
        serialNumber: currentSerialNumber,
        linkNumber: String(selectedRow?.[linkNoHeader] ?? "").trim(),
      });
      const response = await fetch(`/api/rsacs/pending-edit?${params.toString()}`, {
        cache: "no-store",
        signal: abortController.signal,
      });

      // Ignore stale responses from older overlapping requests.
      if (requestSeq !== pendingCheckRequestSeqRef.current) return undefined;

      if (!response.ok) {
        return { requestSeq, pending: null };
      }

      const data = (await response.json()) as { pendingEditRequest?: PendingEditRequest | null };
      if (requestSeq !== pendingCheckRequestSeqRef.current) return undefined;
      return { requestSeq, pending: data.pendingEditRequest ?? null };
    } catch (err) {
      // Ignore abort errors (expected when row selection changes)
      if (err instanceof Error && err.name !== "AbortError") {
        if (requestSeq === pendingCheckRequestSeqRef.current) return { requestSeq, pending: null };
      }
      return undefined;
    }
  }, [sheet, selectedRowKey, currentSerialNumber, selectedRow, linkNoHeader]);

  const refreshPendingRequest = useCallback(async (): Promise<PendingEditRequest | null> => {
    const result = await fetchPendingRequestSnapshot();
    if (!result || result.requestSeq !== pendingCheckRequestSeqRef.current) return null;

    setPendingEditRequest(result.pending);
    setLastPendingCheckTime(Date.now());
    hasCheckedPendingRef.current = true;
    setPendingRequestLoading(false);
    return result.pending;
  }, [fetchPendingRequestSnapshot]);

  useEffect(() => {
    if (!sheet || !selectedRowKey || !currentSerialNumber) {
      return;
    }

    void fetchPendingRequestSnapshot().then((result) => {
      if (!result || result.requestSeq !== pendingCheckRequestSeqRef.current) return;
      setPendingEditRequest(result.pending);
      setLastPendingCheckTime(Date.now());
      hasCheckedPendingRef.current = true;
      setPendingRequestLoading(false);
    });
  }, [sheet, selectedRowKey, currentSerialNumber, fetchPendingRequestSnapshot]);

  // We intentionally do NOT poll frequently. Per requirements we only check
  // for pending edits on initial load (handled above) and immediately
  // before submission. This avoids continuous background checks.

  useEffect(() => {
    return () => {
      if (pendingCheckAbortControllerRef.current) {
        pendingCheckAbortControllerRef.current.abort();
      }
    };
  }, []);

  const handleRowSearchChange = useCallback((value: string) => {
    setRowSearchText(value);
    setShowRowSuggestions(true);

    setSelectedRowKey("");
    setFormValues({});
    setError("");
    setSuccess("");
    resetPendingState();
  }, [resetPendingState]);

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

  const buildRowLabel = useCallback(
    (row: Record<string, string>, rowIndex: number) => {
      const serial = (row[serialHeader] || "").trim() || `Row ${rowIndex + 1}`;
      const nameValue = (row[nameHeader] || "").trim() || "No name";
      const linkNo = (row[linkNoHeader] || "").trim() || "N/A";
      return `S.No. ${serial} | ${nameValue} | Link No: ${linkNo}`;
    },
    [serialHeader, nameHeader, linkNoHeader]
  );

  const fetchLatestSelectedRowSnapshot = useCallback(async (rowKeyOverride?: string): Promise<Record<string, string> | null> => {
    const effectiveRowKey = rowKeyOverride ?? selectedRowKey;
    if (!effectiveRowKey) {
      return null;
    }

    try {
      const rowKeyParam = new URLSearchParams({ rowKey: effectiveRowKey }).toString();
      const primaryUrl = buildRsacsRowsApiUrl(rowKeyParam);
      try {
        const response = await fetch(primaryUrl, {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Primary API failed");
        }

        const data = (await response.json()) as {
          rows?: Record<string, string>[];
        };

        const latestRow = data.rows?.[0] ?? null;
        // Version-change handling: clear request-edit caches/abort controllers if server data changed
        if (typeof window !== "undefined") {
          try {
            const STORAGE_KEY_VERSION = "rsacs_data_version";
            const currentVersion = response.headers.get("X-Data-Version") || (data as { version?: string })?.version;
            if (currentVersion) {
              const previousVersion = localStorage.getItem(STORAGE_KEY_VERSION);
              if (previousVersion && previousVersion !== currentVersion) {
                try {
                  if (pendingCheckAbortControllerRef.current) {
                    try { pendingCheckAbortControllerRef.current.abort(); } catch {}
                  }
                } catch {}
                pendingCheckAbortControllerRef.current = null;
                hasCheckedPendingRef.current = false;
                setPendingEditRequest(null);
                setPendingRequestLoading(false);
              }
            }
            localStorage.setItem(STORAGE_KEY_VERSION, String(currentVersion ?? ""));
          } catch {}
        }

        showToast('cloudflare');
        return latestRow;
      } catch {
        const fallbackResponse = await fetch(`/api/rsacs/rows?${rowKeyParam}`, {
          cache: "no-store",
        });

        if (!fallbackResponse.ok) {
          return null;
        }

        const data = (await fallbackResponse.json()) as {
          rows?: Record<string, string>[];
        };

        const latestRow = data.rows?.[0] ?? null;
        if (typeof window !== "undefined") {
          try {
            const STORAGE_KEY_VERSION = "rsacs_data_version";
            const currentVersion = fallbackResponse.headers.get("X-Data-Version") || (data as { version?: string })?.version;
            if (currentVersion) {
              const previousVersion = localStorage.getItem(STORAGE_KEY_VERSION);
              if (previousVersion && previousVersion !== currentVersion) {
                try {
                  if (pendingCheckAbortControllerRef.current) {
                    try { pendingCheckAbortControllerRef.current.abort(); } catch {}
                  }
                } catch {}
                pendingCheckAbortControllerRef.current = null;
                hasCheckedPendingRef.current = false;
                setPendingEditRequest(null);
                setPendingRequestLoading(false);
              }
            }
            localStorage.setItem(STORAGE_KEY_VERSION, String(currentVersion ?? ""));
          } catch {}
        }

        showToast('fallback');
        return latestRow;
      }
    } catch {
      return null;
    }
  }, [selectedRowKey, showToast]);

  const applySelectedRow = useCallback(
    (value: string) => {
      setSelectedRowKey(value);
      setError("");
      setSuccess("");
      resetPendingState();

      if (!sheet) return;
      const row = sheet.rows[Number(value)];
      if (!row) {
        setFormValues({});
        return;
      }

      const rowIndex = Number(value);
      const headersSnapshot = sheet.headers;
      const requestSeq = ++lastSelectedRowSyncSeqRef.current;
      if ((row[serialHeader] || "").trim()) {
        setPendingRequestLoading(true);
      }
      setFormValues(Object.fromEntries(headersSnapshot.map((header) => [header, row[header] ?? ""])));
      setRowSearchText(rowLabelByKey.get(value) ?? "");
      setShowRowSuggestions(false);

      void fetchLatestSelectedRowSnapshot(value).then((latestRow) => {
        if (!latestRow || requestSeq !== lastSelectedRowSyncSeqRef.current) return;
        updateSheet((current) => {
          if (!current) return current;
          const nextRows = [...current.rows];
          nextRows[rowIndex] = latestRow;
          return { ...current, rows: nextRows };
        });
        setFormValues(Object.fromEntries(headersSnapshot.map((header) => [header, latestRow[header] ?? ""])));
        setRowSearchText(buildRowLabel(latestRow, rowIndex));
      });
    },
    [sheet, rowLabelByKey, resetPendingState, fetchLatestSelectedRowSnapshot, buildRowLabel, updateSheet, serialHeader]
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

    // Re-check pending edits just before submission (strict: no frequent polling)
    setPendingRequestLoading(true);
    const latestPending = await refreshPendingRequest();
    const latestSelectedRow = selectedRow;
    const baselineRow = latestPending?.updatedRow ?? pendingEditRequest?.updatedRow ?? latestSelectedRow;

    const changedFields = sheet.headers.filter((header) =>
      (formValues[header] || "").trim().replace(/\s+/g, " ") !==
      (baselineRow[header] || "").trim().replace(/\s+/g, " ")
    );

    if (changedFields.length === 0) {
      setError(
        pendingEditRequest
          ? "No field changes detected compared to the current pending request."
          : "No field changes detected compared to the current row."
      );
      return;
    }

    // Present posting must be an office/department listed in the post sanctioned cadre list.
    if (presentPostingHeader) {
      const postingValue = (formValues[presentPostingHeader] || "").trim();
      const currentPosting = (latestSelectedRow[presentPostingHeader] || "").trim();
      const unchangedPosting = normalizeOfficeValue(postingValue) === normalizeOfficeValue(currentPosting);

      if (postingValue && !unchangedPosting) {
        if (postingOptionsLoading) {
          setError("The post sanctioned office list is still loading. Please wait a moment and try again.");
          return;
        }
        if (postingOptionsError || !normalizedPostingOptions.has(normalizeOfficeValue(postingValue))) {
          setError("Present posting must be an office/department listed in the post sanctioned cadre list. Please pick from the suggestions.");
          return;
        }
      }
    }

    // If there is now a pending edit and the user didn't tick the replace box,
    // block submission.
    if ((latestPending || pendingEditRequest) && !replacePreviousPending) {
      setError("This row already has a pending edit request. Check the box to replace it.");
      return;
    }

    const originalLines = sheet.headers.map(
      (header) => `- ${header}: ${latestSelectedRow[header] || ""}`
    );
    const editedLines = sheet.headers.map(
      (header) => `- ${header}: ${formValues[header] || ""}`
    );

    const serialNumber = (latestSelectedRow[serialHeader] || "").trim();
    const rowLabel = rowLabelByKey.get(selectedRowKey) ?? `S.No. ${serialNumber}`;
    const structuredPayload = {
      selectedRowKey,
      serialNumber,
      linkNumber: String(latestSelectedRow[linkNoHeader] || "").trim(),
      rowLabel,
      reason: reason.trim(),
      originalRow: Object.fromEntries(sheet.headers.map((header) => [header, latestSelectedRow[header] || ""])),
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
          previousEditedFields?: string[];
          previousRequestId?: string;
          selectedRowKey?: string;
          serialNumber?: string;
        };

        if (res.status === 409) {
          setPendingRequestLoading(true);
          const latestPending = await refreshPendingRequest();

          // If pending fetch lags behind conflict detection, show a minimal pending card
          // so the replace checkbox is still available immediately.
          if (!latestPending) {
            const conflictEditedFields = Array.isArray(data.previousEditedFields)
              ? data.previousEditedFields
              : changedFields;

            setPendingEditRequest({
              id: data.previousRequestId || `conflict-${Date.now()}`,
              createdAt: new Date().toISOString(),
              selectedRowKey: data.selectedRowKey || selectedRowKey,
              serialNumber: data.serialNumber || serialNumber,
              editedFields: conflictEditedFields,
              originalRow: structuredPayload.originalRow,
              updatedRow: Object.fromEntries(conflictEditedFields.map((field) => [field, formValues[field] || ""])),
            });
            setLastPendingCheckTime(Date.now());
            hasCheckedPendingRef.current = true;
          }
        }

        setError(data.error ?? "Failed to submit request.");
        return;
      }

      setSuccess("Edit request submitted successfully. Admin can now accept it.");
      setReason("");
      setReplacePreviousPending(false);

      // Optimistically show pending immediately to avoid a brief "no pending" flicker.
      setPendingEditRequest({
        id: pendingEditRequest?.id || `local-${Date.now()}`,
        createdAt: new Date().toISOString(),
        selectedRowKey,
        serialNumber,
        editedFields: changedFields,
        originalRow: structuredPayload.originalRow,
        updatedRow: structuredPayload.updatedRow,
      });
      setLastPendingCheckTime(Date.now());
      hasCheckedPendingRef.current = true;

      // Reconcile with server shortly after write is persisted.
      window.setTimeout(() => {
        setPendingRequestLoading(true);
        void refreshPendingRequest();
      }, 250);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }, [selectedRow, selectedRowKey, reason, sheet, formValues, name, email, serialHeader, rowLabelByKey, linkNoHeader, replacePreviousPending, pendingEditRequest, refreshPendingRequest, presentPostingHeader, normalizedPostingOptions, postingOptionsLoading, postingOptionsError]);

  useEffect(() => {
    const previousPending = previousPendingEditRef.current;
    const hasAcceptedTransition = Boolean(previousPending && !pendingEditRequest);

    if (hasAcceptedTransition && selectedRowKey && sheet?.headers?.length) {
      const requestSeq = ++lastSelectedRowSyncSeqRef.current;
      const headersSnapshot = sheet.headers;
      const rowIndex = Number(selectedRowKey);
      void fetchLatestSelectedRowSnapshot(selectedRowKey).then((latestRow) => {
        if (!latestRow || requestSeq !== lastSelectedRowSyncSeqRef.current) return;
        updateSheet((current) => {
          if (!current) return current;
          const nextRows = [...current.rows];
          nextRows[rowIndex] = latestRow;
          return { ...current, rows: nextRows };
        });
        setFormValues(Object.fromEntries(headersSnapshot.map((header) => [header, latestRow[header] ?? ""])));
        setRowSearchText(buildRowLabel(latestRow, rowIndex));
      });
    }

    previousPendingEditRef.current = pendingEditRequest;
  }, [pendingEditRequest, selectedRowKey, sheet?.headers, fetchLatestSelectedRowSnapshot, buildRowLabel, updateSheet]);

  if (loadingData) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-4 shadow-lg shadow-amber-100 dark:border-amber-900/70 dark:from-amber-950 dark:via-slate-950 dark:to-orange-950 dark:shadow-black/30 sm:p-6">
        <div className="space-y-4">
          {/* Search bar skeleton */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="h-4 w-24 rounded bg-slate-300 dark:bg-slate-600 animate-pulse"></div>
              <div className="h-10 w-full rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse"></div>
            </div>
            <div className="space-y-1">
              <div className="h-4 w-24 rounded bg-slate-300 dark:bg-slate-600 animate-pulse"></div>
              <div className="h-10 w-full rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse"></div>
            </div>
          </div>

          {/* Form fields skeleton */}
          <div className="mt-6 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="space-y-1">
                  <div className="h-3 w-16 rounded bg-slate-300 dark:bg-slate-600 animate-pulse"></div>
                  <div className="h-9 w-full rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse"></div>
                </div>
              ))}
            </div>

            {/* Textarea skeleton */}
            <div className="space-y-1">
              <div className="h-4 w-32 rounded bg-slate-300 dark:bg-slate-600 animate-pulse"></div>
              <div className="h-24 w-full rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse"></div>
            </div>

            {/* Button skeleton */}
            <div className="h-10 w-40 rounded-md bg-slate-300 dark:bg-slate-600 animate-pulse"></div>
          </div>
        </div>
        <p className="mt-4 text-center text-sm text-slate-600 dark:text-slate-400">Preparing form...</p>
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
      {toast && (
        <div className="mb-4 animate-pulse rounded-lg border-l-4 border-blue-500 bg-blue-50 p-3 text-sm text-blue-700 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-300">
          {toast.message}
        </div>
      )}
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
            {sheet.headers.map((header) => {
              const isSerial = normalizeHeader(header) === normalizeHeader(serialHeader);
              const isPresentPosting =
                Boolean(presentPostingHeader) && normalizeHeader(header) === normalizeHeader(presentPostingHeader);

              const displayValue = formValues[header] ?? "";

              if (isPresentPosting) {
                return (
                  <label key={header} className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">{header}</span>
                    <div className="relative">
                      <input
                        value={displayValue}
                        onChange={(e) => {
                          handleFieldChange(header, e.target.value);
                          setShowPostingSuggestions(true);
                        }}
                        onFocus={() => setShowPostingSuggestions(true)}
                        onBlur={() => {
                          setTimeout(() => {
                            setShowPostingSuggestions(false);
                          }, 120);
                        }}
                        autoComplete="off"
                        placeholder={placeholderFor(header)}
                        className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
                      />
                      {showPostingSuggestions && (
                        <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-amber-200 bg-white shadow-lg dark:border-amber-900/70 dark:bg-slate-900">
                          {postingOptionsLoading ? (
                            <p className="px-3 py-2 text-sm text-slate-500 dark:text-slate-400">
                              Loading post sanctioned office list...
                            </p>
                          ) : postingOptionsError ? (
                            <p className="px-3 py-2 text-sm text-rose-600 dark:text-rose-300">
                              Could not load the post sanctioned office list.
                            </p>
                          ) : visiblePostingOptions.length > 0 ? (
                            <ul>
                              {visiblePostingOptions.map((option) => (
                                <li key={option}>
                                  <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      setFormValues((prev) => ({ ...prev, [header]: option }));
                                      setShowPostingSuggestions(false);
                                    }}
                                    className="w-full border-b border-amber-100 px-3 py-2 text-left text-sm text-slate-800 hover:bg-amber-50 last:border-b-0 dark:border-amber-900/40 dark:text-slate-100 dark:hover:bg-amber-950/30"
                                  >
                                    {option}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="px-3 py-2 text-sm text-slate-500 dark:text-slate-400">
                              No matching office/department found in the post sanctioned cadre list.
                            </p>
                          )}
                        </div>
                      )}
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Type to search, then pick an office/department from the post sanctioned cadre list.
                      </span>
                    </div>
                  </label>
                );
              }

              return (
                <label key={header} className="space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">{header}</span>
                  <input
                    value={displayValue}
                    onChange={(e) => handleFieldChange(header, e.target.value)}
                    readOnly={isSerial}
                    placeholder={placeholderFor(header)}
                    className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:bg-slate-900 dark:text-slate-100 ${
                      isSerial
                        ? "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        : "border-amber-200 bg-white dark:border-amber-900/70"
                    }`}
                  />
                  {isSerial && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Locked serial number</span>
                  )}
                </label>
              );
            })}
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
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
              <div className="flex items-center gap-2">
                <div className="h-4 w-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                <span>Checking for pending edits...</span>
              </div>
            </div>
          ) : pendingEditRequest ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">
                Pending edit exists for this row — created {pendingEditRequest.createdAt ? formatDateTime(pendingEditRequest.createdAt) : "(unknown)"}.
              </p>
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                Review the edited fields below before replacing it.
              </p>
              <div className="mt-2 space-y-1 text-xs">
                {pendingEditRequest.editedFields.map((field) => (
                  <p key={field} className="text-amber-900 dark:text-amber-100">
                    <span className="font-semibold">{field}:</span> <span className="text-amber-700 dark:text-amber-300">{pendingEditRequest.updatedRow[field] || ""}</span>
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
              {lastPendingCheckTime && (
                <p className="mt-2 text-[10px] text-amber-600 dark:text-amber-400">
                  Last checked at {formatTime(lastPendingCheckTime)}
                </p>
              )}
            </div>
          ) : lastPendingCheckTime ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              ✓ No pending edits for this row. Last checked at {formatTime(lastPendingCheckTime)}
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

          {/* Helpful explanation when submission is blocked due to an existing pending edit */}
          {((error && error.includes("pending edit request")) || (pendingEditRequest && !replacePreviousPending)) && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">Why your submission is blocked</p>
              <ul className="mt-1 ml-4 list-disc text-xs text-amber-800 dark:text-amber-200">
                <li>There is already a pending edit request for this row that an admin will review.</li>
                <li>To replace that pending request with yours, check <span className="font-semibold">Replace the pending edit request with this one</span>.</li>
                <li>If you do not replace it, your submission will be blocked to avoid creating duplicate/conflicting edits.</li>
                <li>If you believe the pending request is incorrect, you can wait for admin action or contact the site admins to remove it.</li>
              </ul>
            </div>
          )}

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
