"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { RsacsInitialData } from "@/lib/rsacs-data";
import { buildRsacsRowsApiUrl, fetchRsacsAllRows, setRsacsClientCache } from "@/lib/rsacs-client";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type RsacsRow = Record<string, string>;
type CadreFilter = "all" | "aao1" | "aao2" | "jra";
type RsacsApiResponse = {
  name: string;
  headers: string[];
  rows: RsacsRow[];
  totalRows: number;
  matchedRows: number;
  counts: {
    aao1: number;
    aao2: number;
    jra: number;
  };
  version?: string;
};

const DISPLAY_INITIAL = 16;
const LOAD_MORE_SIZE = 30;
const BACKGROUND_PREFETCH_SIZE = 24;
const LOAD_MORE_THROTTLE_MS = 200;
const MIN_SERVER_SEARCH_CHARS = 2;
const SEARCH_DEBOUNCE_MS = 200;
const STORAGE_KEY_VERSION = "rsacs_data_version";
const inFlightRowRequests = new Map<string, Promise<RsacsApiResponse>>();
const inFlightAbortControllers = new Map<string, AbortController>();
const searchResultsCache = new Map<string, RsacsApiResponse>();

function joiningDateToInput(value: string): string {
  const trimmed = value.trim();
  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const [, day, month, year] = slashMatch;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : "";
}

function joiningDateFromInput(value: string): string {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function getCadreFilterKey(row: RsacsRow, headers: string[]): Exclude<CadreFilter, "all"> | null {
  const postHeader = headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post");
  const post = String(postHeader ? row[postHeader] : "").toLowerCase().replace(/\s+/g, " ").trim();

  if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(post)) return "aao1";
  if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(post)) return "aao2";
  if (/\bjra\b|junior accountant/.test(post)) return "jra";
  return null;
}

async function fetchRsacsRows(
  query: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
  onSourceDetected?: (source: "cloudflare") => void,
  all: boolean = false
): Promise<RsacsApiResponse> {
  const requestKey = `${query}::${offset}::${limit}::${all ? "all" : ""}`;
  
  // Check cache first for search queries (offset=0)
  if (query && offset === 0 && !all && searchResultsCache.has(requestKey)) {
    return searchResultsCache.get(requestKey)!;
  }

  const existing = inFlightRowRequests.get(requestKey);
  if (existing && !signal) {
    return existing;
  }

  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });

  if (query) {
    params.set("q", query);
  }

  if (all) {
    params.set("all", "1");
  }

  const requestPromise = (async () => {
    const cacheMode: RequestCache = query ? "default" : "force-cache";
    // Always use worker for both search and non-search queries.
    const primaryUrl = buildRsacsRowsApiUrl(params);
    
    const response = await fetch(primaryUrl, {
      cache: cacheMode,
      headers: { Accept: "application/json" },
      signal,
    });

    if (!response.ok) {
      throw new Error("Failed to load RSACS rows.");
    }

    const data = (await response.json()) as RsacsApiResponse;
    const version = response.headers.get("X-Data-Version") || data.version;

    // Track data version for consistency (server revalidates every 60s)
    if (typeof window !== "undefined") {
      const currentVersion = version;
      if (currentVersion) {
        try {
          const previousVersion = localStorage.getItem(STORAGE_KEY_VERSION);
          if (previousVersion && previousVersion !== currentVersion) {
            // Clear client-side caches to avoid showing stale search/results
            searchResultsCache.clear();
            inFlightRowRequests.clear();
            try {
              for (const c of inFlightAbortControllers.values()) {
                try { c.abort(); } catch {}
              }
            } catch {}
            inFlightAbortControllers.clear();
          }
        } catch {}

        localStorage.setItem(STORAGE_KEY_VERSION, currentVersion);
      }
    }

    if (query && offset === 0) {
      searchResultsCache.set(requestKey, data);
    }

    onSourceDetected?.("cloudflare");
    return data;
  })().finally(() => {
    inFlightRowRequests.delete(requestKey);
  });

  if (!signal) {
    inFlightRowRequests.set(requestKey, requestPromise);
  }
  return requestPromise;
}

/**
 * Renders its children into document.body so they escape any parent overflow,
 * clipping, or stacking context (including the scrollable table wrapper).
 * Falls back to inline rendering on the server/first paint to avoid hydration
 * mismatches.
 */
function ModalPortal({ children }: { children: React.ReactNode }) {
  // `useSyncExternalStore` gives the client a stable client-only value during
  // the post-hydration render without calling setState inside an effect.
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  if (!isClient || typeof document === "undefined") return <>{children}</>;
  return createPortal(children, document.body);
}

/**
 * Compute a viewport-safe position for the modal relative to the trigger point
 * captured from a pointer/touch event. Works for right-click (mouse) and
 * long-press (touch) by receiving the same event coordinates.
 */
function computeModalPosition(
  anchorX: number,
  anchorY: number,
  anchorWidth: number,
  anchorHeight: number,
  modalWidth: number,
  modalHeight: number,
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number; placement: "right" | "left" | "below" | "above" } {
  const margin = 8;
  // Anchor is the clicked cell/point; the modal has its own measured size so
  // clamping and placement use the dialog's real dimensions.
  const anchorW = anchorWidth > 0 ? anchorWidth : 0;
  const anchorH = anchorHeight > 0 ? anchorHeight : 0;
  const minW = Math.min(modalWidth || 340, viewportWidth - margin * 2);
  const minH = Math.min(modalHeight || 420, viewportHeight - margin * 2);
  const roomRight = viewportWidth - (anchorX + anchorW) - margin;
  const roomLeft = anchorX - margin;

  // Prefer beside the anchor; fall back to below/above when there is no
  // horizontal room on either side (very narrow screens).
  const placement: "right" | "left" | "below" = roomRight >= minW
    ? "right"
    : roomLeft >= minW
      ? "left"
      : "below";

  let x: number;
  let y: number;

  if (placement === "below") {
    // Open immediately beneath the anchor; flip above it if it would overflow.
    x = anchorX;
    const belowY = anchorY + anchorH + margin;
    if (belowY + minH > viewportHeight - margin && anchorY - minH - margin >= margin) {
      y = anchorY - minH - margin;
      return clampPosition({ x, y, placement: "above" }, minW, minH, viewportWidth, viewportHeight, margin);
    }
    y = Math.min(belowY, viewportHeight - margin - minH);
    return clampPosition({ x, y, placement: "below" }, minW, minH, viewportWidth, viewportHeight, margin);
  }

  x = placement === "right" ? anchorX + anchorW + margin : anchorX - minW - margin;
  // Vertically centre on the anchor when possible, otherwise clamp inside.
  const desiredY = anchorY + anchorH / 2 - minH / 2;
  y = Math.max(margin, Math.min(desiredY, viewportHeight - margin - minH));

  return clampPosition({ x, y, placement }, minW, minH, viewportWidth, viewportHeight, margin);
}

function clampPosition(
  position: { x: number; y: number; placement: "right" | "left" | "below" | "above" },
  minW: number,
  minH: number,
  viewportWidth: number,
  viewportHeight: number,
  margin: number
): { x: number; y: number; placement: "right" | "left" | "below" | "above" } {
  const x = Math.max(margin, Math.min(position.x, viewportWidth - margin - minW));
  const y = Math.max(margin, Math.min(position.y, viewportHeight - margin - minH));
  return { x, y, placement: position.placement };
}

export default function SearchableTable({
  initialData,
  onSourceDetected,
  onShowToast,
  initialSearch,
  initialCadre,
}: {
  initialData?: RsacsInitialData;
  onSourceDetected?: (source: "cloudflare") => void;
  onShowToast?: (message: string) => void;
  initialSearch?: string;
  initialCadre?: CadreFilter;
}) {
  const isPreloadingData = false;
  const [searchInput, setSearchInput] = useState(initialSearch ?? "");
  const [searchQuery, setSearchQuery] = useState((initialSearch ?? "").trim().toLowerCase());
  const [sheetName, setSheetName] = useState(initialData?.name ?? "RSACS Cadre List");
  const [headers, setHeaders] = useState<string[]>(initialData?.headers ?? []);
  const [allRows, setAllRows] = useState<RsacsRow[]>(initialData?.rows ?? []);
  const [totalRows, setTotalRows] = useState(initialData?.totalRows ?? 0);
  const [serverCounts, setServerCounts] = useState(initialData?.counts ?? {
    aao1: 0,
    aao2: 0,
    jra: 0,
  });
  const [allCounts, setAllCounts] = useState(initialData?.counts ?? {
    aao1: 0,
    aao2: 0,
    jra: 0,
  });
  const [serverSearchRows, setServerSearchRows] = useState<RsacsRow[] | null>(null);
  const [serverSearchMatchedRows, setServerSearchMatchedRows] = useState(0);
  const [isServerSearchLoading, setIsServerSearchLoading] = useState(
    (initialSearch ?? "").trim().length >= MIN_SERVER_SEARCH_CHARS
  );
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(!initialData);
  const [displayCount, setDisplayCount] = useState(initialData ? Math.min(DISPLAY_INITIAL, initialData.rows.length) : 0);
  const [error, setError] = useState<string | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const lastLoadTimeRef = useRef(0);
  const searchRequestVersionRef = useRef(0);
  const baseFetchOffsetRef = useRef(initialData?.rows.length ?? 0);
  const useServerSearch = searchQuery.length >= MIN_SERVER_SEARCH_CHARS;
  const isServerSearchMode = searchQuery !== "" && useServerSearch;
  const counts = isServerSearchMode && serverSearchRows ? serverCounts : allCounts;
  const normalizedSearchInput = searchInput.trim().toLowerCase();
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [cadreFilter, setCadreFilter] = useState<CadreFilter>(initialCadre ?? "all");
  const [cadreRows, setCadreRows] = useState<RsacsRow[] | null>(null);
  // When sorting is active we fetch the COMPLETE dataset (all rows, or all
  // matched rows for the current search) so the sort applies to the whole
  // list rather than just the incrementally-loaded/visible rows.
  const [fullRowsResult, setFullRowsResult] = useState<{ key: string; rows: RsacsRow[] } | null>(null);
  const [departmentModal, setDepartmentModal] = useState<{
    row: RsacsRow;
    rowKey: string;
    serialNumber: string;
    linkNumber: string;
    name: string;
    presentPosting: string;
    joiningDate: string;
    anchorX: number;
    anchorY: number;
    anchorWidth: number;
    anchorHeight: number;
  } | null>(null);
  const [departmentOptions, setDepartmentOptions] = useState<string[]>([]);
  const [departmentSearch, setDepartmentSearch] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [departmentLoading, setDepartmentLoading] = useState(false);
  const [departmentError, setDepartmentError] = useState("");
  const [departmentSubmitting, setDepartmentSubmitting] = useState(false);
  const [pendingDepartmentRequest, setPendingDepartmentRequest] = useState<{
    id: string;
    editedFields: string[];
  } | null>(null);
  const [pendingDepartmentLoading, setPendingDepartmentLoading] = useState(false);
  const [requestUpdateChecked, setRequestUpdateChecked] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  const departmentModalRef = useRef<HTMLDivElement | null>(null);
  const [departmentModalPosition, setDepartmentModalPosition] = useState({ x: 0, y: 0 });
  const MODAL_MARGIN = 8;
  const MOBILE_VIEWPORT_WIDTH = 480;
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (!departmentModal) return;
    const modal = departmentModalRef.current;
    if (!modal) return;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    const measure = () => {
      const rect = modal.getBoundingClientRect();
      // Use the real measured size so clamping stays accurate whether the
      // dialog content is still loading (small) or fully rendered (tall).
      // Anchor dims come from the clicked cell; modal dims from the dialog's
      // measured rect so placement and clamping are accurate.
      const position = computeModalPosition(
        departmentModal.anchorX,
        departmentModal.anchorY,
        departmentModal.anchorWidth,
        departmentModal.anchorHeight,
        rect.width || 340,
        rect.height || 420,
        viewportWidth,
        viewportHeight
      );
      setDepartmentModalPosition((current) =>
        current.x === position.x && current.y === position.y ? current : { x: position.x, y: position.y }
      );
    };

    // Measure after layout so the modal's real width/height are known. The
    // content (department list) can change height after it loads, so we run a
    // short settle loop, then rely on ResizeObserver for ongoing changes.
    let cancelled = false;
    let frames = 0;
    const settle = () => {
      if (cancelled) return;
      measure();
      if (frames < 10) {
        frames += 1;
        requestAnimationFrame(settle);
      }
    };
    requestAnimationFrame(settle);

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(modal);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [departmentModal]);

  useEffect(() => {
    const updateViewport = () =>
      setIsMobileViewport(window.innerWidth <= MOBILE_VIEWPORT_WIDTH);
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  const openDepartmentModal = useCallback((row: RsacsRow, trigger?: { clientX: number; clientY: number; clientWidth?: number; clientHeight?: number }) => {
    const serialHeader =
      headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "sno") ??
      headers.find((header) => /serial|sno|srno/i.test(header)) ??
      "";
    const nameHeader = headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "name") ?? "";
    const linkNoHeader =
      headers.find((header) => {
        const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
        return normalized === "linkno" || normalized === "linknumber";
      }) ??
      headers.find((header) => /link/i.test(header)) ??
      "";
    const presentPostingHeader = headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "presentposting" || normalized === "present_posting";
    }) ?? "";
    const joiningHeader = headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "joiningatpresentposting" || normalized.includes("joiningpresentposting");
    }) ?? "";
    const serialNumber = String(serialHeader ? row[serialHeader] ?? "" : "").trim();
    const name = String(nameHeader ? row[nameHeader] ?? "" : "").trim();
    const linkNumber = String(linkNoHeader ? row[linkNoHeader] ?? "" : "").trim();
    const presentPosting = String(presentPostingHeader ? row[presentPostingHeader] ?? "" : "").trim();
    const joiningDateValue = String(joiningHeader ? row[joiningHeader] ?? "" : "").trim();

    let rowKey = "-1";
    const matchedIndex = allRows.findIndex((candidate) =>
      headers.every((header) => String(candidate[header] ?? "") === String(row[header] ?? ""))
    );
    if (matchedIndex >= 0) rowKey = String(matchedIndex);

    const anchorX = trigger?.clientX ?? 0;
    const anchorY = trigger?.clientY ?? 0;
    // The click coordinates are the anchor point. The modal is positioned
    // relative to that point so it appears beside (and near) the clicked post;
    // the cell's own rect is not used for placement to avoid pushing it away
    // from the cursor when the cell is wide.
    const anchorWidth = 0;
    const anchorHeight = 0;

    // Compute an initial viewport-safe position immediately so the modal never
    // flashes at the top-left before measurements land. The effect below
    // refines it once the real dialog dimensions are measured. Until then the
    // modal falls back to its default 340x420 size for clamping.
    const initialPosition = computeModalPosition(
      anchorX,
      anchorY,
      anchorWidth,
      anchorHeight,
      340,
      420,
      typeof window !== "undefined" ? window.innerWidth : 1024,
      typeof window !== "undefined" ? window.innerHeight : 768
    );

    setDepartmentModalPosition({ x: initialPosition.x, y: initialPosition.y });

    setDepartmentModal({
      row,
      rowKey,
      serialNumber,
      linkNumber,
      name,
      presentPosting,
      joiningDate: joiningDateValue,
      anchorX,
      anchorY,
      anchorWidth,
      anchorHeight,
    });
    setSelectedDepartment(presentPosting);
    setJoiningDate(joiningDateToInput(joiningDateValue));
    setDepartmentSearch("");
    setDepartmentError("");
    setPendingDepartmentRequest(null);
    setPendingDepartmentLoading(true);
    setDepartmentLoading(true);
    setRequestUpdateChecked(false);
  }, [allRows, headers]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!departmentModal) return;

    let cancelled = false;

    void (async () => {
      try {
        const params = new URLSearchParams({
          rowKey: departmentModal.rowKey,
          serialNumber: departmentModal.serialNumber,
          linkNumber: departmentModal.linkNumber,
        });
        const response = await fetch(`/api/rsacs/pending-edit?${params.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Could not check pending requests.");
        const data = (await response.json()) as {
          pendingEditRequest?: {
            id: string;
            editedFields: string[];
          } | null;
        };
        if (!cancelled) {
          setPendingDepartmentRequest(data.pendingEditRequest ?? null);
        }
      } catch {
        if (!cancelled) setPendingDepartmentRequest(null);
      } finally {
        if (!cancelled) setPendingDepartmentLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [departmentModal]);

  useEffect(() => {
    if (!departmentModal) return;

    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !departmentSubmitting) {
        event.preventDefault();
        setDepartmentModal(null);
      }
    };

    window.addEventListener("keydown", handleDialogKeyDown);
    return () => window.removeEventListener("keydown", handleDialogKeyDown);
  }, [departmentModal, departmentSubmitting]);

  useEffect(() => {
    if (!departmentModal) return;

    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch("/postsanctioned/postsanctioned-snapshot.json", {
          cache: "force-cache",
        });
        if (!response.ok) throw new Error("Could not load department list.");

        const data = (await response.json()) as {
          rows: Record<string, string>[];
        };
        if (cancelled) return;

        const fieldNames = ["Office", "Office Name", "Office/Department", "Department", "Office_Name"];
        const values = new Set<string>();
        for (const row of data.rows ?? []) {
          for (const header of Object.keys(row)) {
            if (!fieldNames.some((name) => name.toLowerCase() === header.toLowerCase())) continue;
            const value = String(row[header] ?? "").trim();
            if (value) values.add(value);
          }
        }

        setDepartmentOptions(Array.from(values).sort((a, b) => a.localeCompare(b)));
        setDepartmentError("");
      } catch (error) {
        if (!cancelled) {
          setDepartmentError(error instanceof Error ? error.message : "Could not load department list.");
        }
      } finally {
        if (!cancelled) setDepartmentLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [departmentModal]);

  const submitDepartmentUpdate = useCallback(async () => {
    if (!departmentModal || departmentSubmitting) return;
    if (pendingDepartmentLoading) {
      setDepartmentError("Checking for an existing request. Please wait.");
      return;
    }
    if (pendingDepartmentRequest && !requestUpdateChecked) {
      setDepartmentError("A request is already pending for this person. Check the update-request box before submitting a replacement.");
      return;
    }

    const presentPostingHeader =
      headers.find((header) => {
        const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
        return normalized === "presentposting" || normalized === "present_posting";
      }) ?? "";
    const joiningHeader =
      headers.find((header) => {
        const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
        return normalized === "joiningatpresentposting" || normalized.includes("joiningpresentposting");
      }) ?? "";
    if (!presentPostingHeader) {
      setDepartmentError("Present Posting column was not found in the SAS list.");
      return;
    }

    const department = selectedDepartment.trim();
    const normalizedDepartment = department.toLowerCase().replace(/\s+/g, " ").trim();
    const originalDepartment = departmentModal.presentPosting.trim();
    const normalizedOriginalDepartment = originalDepartment.toLowerCase().replace(/\s+/g, " ").trim();
    const departmentChanged =
      normalizedDepartment !== normalizedOriginalDepartment;
    const joiningDateValue = joiningDate.trim();
    const dateChanged =
      joiningHeader
        ? joiningDateValue !== joiningDateToInput(departmentModal.joiningDate)
        : false;

    if (!departmentChanged) {
      setDepartmentError("Select the current department before submitting.");
      return;
    }
    if (departmentChanged && !departmentOptions.some((option) =>
      option.toLowerCase().replace(/\s+/g, " ").trim() === normalizedDepartment
    )) {
      setDepartmentError("Please select a department from the list.");
      return;
    }

    const originalRow = departmentModal.row;
    const updatedRow = {
      ...originalRow,
    };
    if (departmentChanged) updatedRow[presentPostingHeader] = department;
    if (dateChanged && joiningHeader) {
      updatedRow[joiningHeader] = joiningDateFromInput(joiningDateValue);
    }
    const serialHeader =
      headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "sno") ??
      headers.find((header) => /serial|sno|srno/i.test(header)) ??
      "";
    const serialNumber = String(serialHeader ? originalRow[serialHeader] ?? departmentModal.serialNumber : departmentModal.serialNumber).trim();
    const rowLabel = `S.No. ${serialNumber}${departmentModal.name ? ` | ${departmentModal.name}` : ""}`;
    const reasonParts: string[] = [];
    if (departmentChanged) {
      reasonParts.push(`Current posted department updated from "${originalDepartment}" to "${department}".`);
    }
    if (dateChanged) {
      reasonParts.push(`Joining date at present posting updated from "${departmentModal.joiningDate}" to "${joiningDateFromInput(joiningDate.trim())}".`);
    }
    const reason = reasonParts.join(" ");
    const payload = {
      selectedRowKey: departmentModal.rowKey,
      serialNumber,
      linkNumber: departmentModal.linkNumber,
      rowLabel,
      reason,
      originalRow,
      updatedRow,
    };
    const message = [
      "SAS Department Update Request",
      `Selected Row: ${departmentModal.rowKey}`,
      `Serial Number: ${serialNumber}`,
      `Row Label: ${rowLabel}`,
      "Original row:",
      ...Object.entries(originalRow).map(([key, value]) => `- ${key}: ${String(value)}`),
      "Requested updated row:",
      ...(departmentChanged ? [`- ${presentPostingHeader}: ${department}`] : []),
      ...(dateChanged && joiningHeader ? [`- ${joiningHeader}: ${joiningDateFromInput(joiningDate.trim())}`] : []),
      `Reason: ${reason}`,
      "REQUEST_EDIT_PAYLOAD_START",
      JSON.stringify(payload),
      "REQUEST_EDIT_PAYLOAD_END",
    ].join("\n");

    setDepartmentSubmitting(true);
    setDepartmentError("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "edit-request",
          message,
          replacePrevious: Boolean(pendingDepartmentRequest && requestUpdateChecked),
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Failed to submit department update.");
      }
      setDepartmentModal(null);
      onShowToast?.(`Department update request submitted: ${department}`);
    } catch (error) {
      setDepartmentError(error instanceof Error ? error.message : "Failed to submit department update.");
    } finally {
      setDepartmentSubmitting(false);
    }
  }, [
    departmentModal,
    departmentSubmitting,
    departmentOptions,
    headers,
    joiningDate,
    selectedDepartment,
    pendingDepartmentLoading,
    pendingDepartmentRequest,
    requestUpdateChecked,
    onShowToast,
  ]);

  const copySearchLink = useCallback(() => {
    const params = new URLSearchParams();
    if (searchInput.trim()) {
      params.set("q", searchInput.trim());
    }
    if (cadreFilter !== "all") {
      params.set("cadre", cadreFilter);
    }
    const url = params.toString() ? `${window.location.origin}/articles/sas-list?${params.toString()}` : window.location.origin + "/articles/sas-list";
    navigator.clipboard.writeText(url).then(() => {
      onShowToast?.("Link copied to clipboard!");
    }).catch(() => {
      onShowToast?.("Failed to copy link");
    });
  }, [searchInput, cadreFilter, onShowToast]);

  const selectCadre = useCallback((filter: CadreFilter) => {
    setCadreFilter(filter);
    setCadreRows(null);
    setFullRowsResult(null);
    // Cadre buttons are a focused view, so do not retain a text-search filter.
    setSearchInput("");
    setSearchQuery("");
    setServerSearchRows(null);
    setServerSearchMatchedRows(0);
    setIsServerSearchLoading(false);
    setDisplayCount(DISPLAY_INITIAL);
  }, []);

  const handleSort = useCallback((header: string) => {
    if (sortColumn === header) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(header);
      setSortDirection("asc");
    }
  }, [sortColumn]);

  const fetchRsacsRowsWithToast = useCallback((
    query: string,
    offset: number,
    limit: number,
    signal?: AbortSignal
  ) => {
    return fetchRsacsRows(
      query,
      offset,
      limit,
      signal,
      onSourceDetected
    );
  }, [onSourceDetected]);

  // Debounce user input into an actual search query used by effects and fetches.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const nextQuery = searchInput.trim().toLowerCase();
      setSearchQuery(nextQuery);
      setFullRowsResult(null);

      if (nextQuery.length >= MIN_SERVER_SEARCH_CHARS) {
        setIsServerSearchLoading(true);
        setDisplayCount(DISPLAY_INITIAL);
        return;
      }

      setServerSearchRows(null);
      setServerSearchMatchedRows(0);
      setIsServerSearchLoading(false);
      setDisplayCount(DISPLAY_INITIAL);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Search debounce effect
  useEffect(() => {
    let cancelled = false;

    if (!initialData) {
      void (async () => {
        try {
          const data = await fetchRsacsRowsWithToast("", 0, DISPLAY_INITIAL);
          if (cancelled) return;

          setSheetName(data.name);
          setHeaders(data.headers);
          setAllRows(data.rows);
          setTotalRows(data.totalRows);
          setServerCounts(data.counts);
          setAllCounts(data.counts);
          setDisplayCount(Math.min(DISPLAY_INITIAL, data.rows.length));
          baseFetchOffsetRef.current = data.rows.length;
          try {
            setRsacsClientCache({
              name: data.name,
              headers: data.headers,
              rows: data.rows,
              totalRows: data.totalRows,
              matchedRows: data.matchedRows ?? data.rows.length,
              isPartial: data.rows.length < data.totalRows,
              counts: data.counts,
              version: data.version,
            });
          } catch {}
          setError(null);
        } catch (err) {
          if (!cancelled) {
            setError((err as Error)?.message || "Failed to load RSACS data");
          }
        } finally {
          if (!cancelled) {
            setIsInitialLoading(false);
          }
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [initialData, fetchRsacsRowsWithToast]);

  useEffect(() => {
    if (headers.length === 0 || allRows.length === 0) {
      return;
    }

    setRsacsClientCache({
      name: sheetName,
      headers,
      rows: allRows,
      totalRows,
      matchedRows: totalRows,
      isPartial: allRows.length < totalRows,
      counts,
      version: localStorage.getItem(STORAGE_KEY_VERSION) || undefined,
    });
  }, [allRows, counts, headers, sheetName, totalRows]);

  // We'll offload building searchables and running local queries to a WebWorker.
  const workerRef = useRef<Worker | null>(null);
  const lastSentCountRef = useRef(0);
  const [localSearchResult, setLocalSearchResult] = useState<{ query: string; indices: number[] } | null>(null);
  const [lastNonEmptyIndices, setLastNonEmptyIndices] = useState<number[]>([]);

  useEffect(() => {
    // Create worker from blob
    const workerCode = `
      let headers = [];
      let searchables = [];
      const buildSearchables = (rows) => {
        searchables = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const parts = [];
          for (let h = 0; h < headers.length; h++) {
            const key = headers[h];
            const v = String(row[key] || '').toLowerCase();
            parts.push(v);
          }
          searchables.push(parts.join(' '));
        }
      };

      self.onmessage = (e) => {
        const msg = e.data;
        if (msg?.type === 'init') {
          headers = msg.headers || [];
          buildSearchables(msg.rows || []);
          self.postMessage({ type: 'ready', count: searchables.length });
          return;
        }
        if (msg?.type === 'append') {
          const rows = msg.rows || [];
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const parts = [];
            for (let h = 0; h < headers.length; h++) {
              const key = headers[h];
              const v = (row[key] || '').toLowerCase();
              parts.push(v);
            }
            searchables.push(parts.join(' '));
          }
          self.postMessage({ type: 'appended', added: rows.length, count: searchables.length });
          return;
        }
        if (msg?.type === 'query') {
          const q = (msg.q || '').trim().toLowerCase();
          if (!q) {
            // return all indices
            const indices = Array.from({ length: searchables.length }, (_, i) => i);
            self.postMessage({ type: 'result', q, indices, count: indices.length });
            return;
          }
          const tokens = q.split(/\s+/).filter(Boolean);
          const indices = [];
          for (let i = 0; i < searchables.length; i++) {
            const s = searchables[i];
            let ok = true;
            for (let t = 0; t < tokens.length; t++) {
              if (!s.includes(tokens[t])) {
                ok = false;
                break;
              }
            }
            if (ok) indices.push(i);
          }
          self.postMessage({ type: 'result', q, indices, count: indices.length });
          return;
        }
        if (msg?.type === 'reset') {
          headers = msg.headers || [];
          buildSearchables(msg.rows || []);
          self.postMessage({ type: 'reset:done', count: searchables.length });
          return;
        }
      };
    `;

    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    workerRef.current = worker;

    worker.onmessage = (ev) => {
      const msg = ev.data;
      if (msg?.type === 'result') {
        const indices = msg.indices || [];
        setLocalSearchResult({ query: msg.q, indices });
        if (indices.length > 0) {
          setLastNonEmptyIndices(indices);
        }
      }
      // ignore appended/reset acknowledgements
      if (msg?.type === 'appended' || msg?.type === 'reset:done' || msg?.type === 'ready') {
        // noop for now
      }
    };

    // initialize headers and rows so searches work immediately
    worker.postMessage({ type: 'init', headers, rows: allRows });

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [headers, allRows]);

  // Rebuild the worker index when headers change.
  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;
    worker.postMessage({ type: 'reset', headers, rows: allRows });
    lastSentCountRef.current = allRows.length;
  }, [allRows, headers]);

  // Send new rows to worker when allRows grows.
  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;
    const last = lastSentCountRef.current;
    if (allRows.length > last) {
      const newRows = allRows.slice(last);
      worker.postMessage({ type: 'append', rows: newRows });
      lastSentCountRef.current = allRows.length;
    }
  }, [allRows]);

  useEffect(() => {
    const requestVersion = ++searchRequestVersionRef.current;
    const controller = new AbortController();
    inFlightAbortControllers.set('search', controller);

    if (!searchQuery || !useServerSearch) {
      controller.abort();
      return () => {
        controller.abort();
        inFlightAbortControllers.delete("search");
      };
    }

    let cancelled = false;

    void (async () => {
      try {
        const data = await fetchRsacsRowsWithToast(searchQuery, 0, BACKGROUND_PREFETCH_SIZE, controller.signal);
        if (cancelled || requestVersion !== searchRequestVersionRef.current) {
          return;
        }

        setServerSearchRows(data.rows);
        setServerSearchMatchedRows(data.matchedRows);
        setServerCounts(data.counts);
        setDisplayCount(Math.min(DISPLAY_INITIAL, data.rows.length));
      } catch (error) {
        if (cancelled || requestVersion !== searchRequestVersionRef.current || error instanceof DOMException) {
          return;
        }

        setServerSearchRows([]);
        setServerSearchMatchedRows(0);
      } finally {
        if (requestVersion === searchRequestVersionRef.current) {
          setIsServerSearchLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      inFlightAbortControllers.delete('search');
    };
  }, [searchQuery, useServerSearch, fetchRsacsRowsWithToast]);

  // The initial response is intentionally paginated. Fetch the complete dataset
  // before applying an exact cadre filter so a count button always shows every
  // member of that cadre, not just the rows that have loaded so far.
  useEffect(() => {
    if (cadreFilter === "all") {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    void fetchRsacsAllRows(controller.signal)
      .then((data) => {
        if (!cancelled) {
          setCadreRows(data.rows.filter((row) => getCadreFilterKey(row, data.headers) === cadreFilter));
        }
      })
      .catch(() => {
        if (!cancelled) setCadreRows([]);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [cadreFilter]);

  // Ask worker to run queries for local filtering.
  useEffect(() => {
    const worker = workerRef.current;

    if (!isServerSearchMode && normalizedSearchInput && worker) {
      worker.postMessage({ type: 'query', q: normalizedSearchInput });
    }
  }, [normalizedSearchInput, isServerSearchMode, allRows, headers]);

  const localFilteredIndices = useMemo(() => {
    if (isServerSearchMode) return [];
    if (!normalizedSearchInput) return allRows.map((_, index) => index);
    if (localSearchResult) return localSearchResult.indices;

    const tokens = normalizedSearchInput.split(/\s+/).filter(Boolean);
    return allRows.flatMap((row, index) => {
      const searchable = headers.map((header) => (row[header] || "").toLowerCase()).join(" ");
      return tokens.every((token) => searchable.includes(token)) ? [index] : [];
    });
  }, [allRows, headers, isServerSearchMode, localSearchResult, normalizedSearchInput]);

  // Always show local results immediately; overlay with server results when ready.
  // While the local worker is searching, keep showing the last non-empty result set
  // to avoid flashing "0 results" between keystrokes.
  const localRows = localFilteredIndices.map((i) => allRows[i]).filter(Boolean);
  // If worker returns empty for a non-empty query, prefer the last non-empty result
  // to avoid flashing "0 results" between keystrokes.
  const hasFallback = lastNonEmptyIndices.length > 0 && normalizedSearchInput.length > 0;
  const displayLocalRows = (localRows.length === 0 && hasFallback) ? lastNonEmptyIndices.map((i) => allRows[i]).filter(Boolean) : localRows;

  const rows = isServerSearchMode && serverSearchRows ? serverSearchRows : displayLocalRows;
  const matchedRows = isServerSearchMode && serverSearchRows ? serverSearchMatchedRows : (displayLocalRows.length === 0 && hasFallback ? lastNonEmptyIndices.length : localFilteredIndices.length);

  // Fetch the COMPLETE dataset when a sort is active (so sorting applies to the
  // whole list) or when a cadre filter is combined with a search (so the search
  // runs inside that cadre with exact counts, instead of being ignored).
  // `fullRows` overrides `rows` for display while it is set.
  const needsCompleteSet = Boolean(sortColumn) || (cadreFilter !== "all" && isServerSearchMode);
  const completeSetKey = `${isServerSearchMode ? "server" : "local"}::${searchQuery}::${cadreFilter}`;
  const fullRows = fullRowsResult?.key === completeSetKey ? fullRowsResult.rows : null;

  useEffect(() => {
    if (!needsCompleteSet) return;

    let cancelled = false;
    const controller = new AbortController();
    inFlightAbortControllers.set("sort-full", controller);
    void (async () => {
      try {
        const data = isServerSearchMode
          ? await fetchRsacsRows(searchQuery, 0, Number.MAX_SAFE_INTEGER, controller.signal, onSourceDetected, true)
          : await fetchRsacsAllRows(controller.signal);
        if (cancelled) return;

        let completeRows = data.rows;
        // When the server isn't doing the searching (e.g. 1-character searches),
        // apply the search text over the complete set here.
        if (!isServerSearchMode && searchQuery) {
          const tokens = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
          if (tokens.length > 0) {
            completeRows = completeRows.filter((row) => {
              const searchable = data.headers.map((h) => (row[h] || "").toLowerCase()).join(" ");
              return tokens.every((t) => searchable.includes(t));
            });
          }
        }

        setFullRowsResult({
          key: completeSetKey,
          rows: cadreFilter === "all"
            ? completeRows
            : completeRows.filter((row) => getCadreFilterKey(row, data.headers) === cadreFilter),
        });
      } catch {
        if (!cancelled) {
          setFullRowsResult((current) => current?.key === completeSetKey ? null : current);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      inFlightAbortControllers.delete("sort-full");
    };
  }, [needsCompleteSet, completeSetKey, sortColumn, isServerSearchMode, searchQuery, onSourceDetected, cadreFilter]);

  // The dataset that sorting/display should operate on: the complete fetched set
  // when sorting or when a cadre filter is combined with a search; otherwise the
  // incrementally-loaded `rows`, refined by the cadre filter.
  const effectiveRows = useMemo(() => {
    if (fullRows) return fullRows;
    if (cadreFilter === "all") return rows;

    // Cadre filter active: prefer the complete cadre set, refined by the search.
    if (cadreRows) {
      if (!searchQuery) return cadreRows;
      if (isServerSearchMode && serverSearchRows) {
        // Instant (partial) intersection while the complete fetch is in flight
        return serverSearchRows.filter((row) => getCadreFilterKey(row, headers) === cadreFilter);
      }
      const tokens = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return cadreRows;
      return cadreRows.filter((row) => {
        const searchable = headers.map((h) => (row[h] || "").toLowerCase()).join(" ");
        return tokens.every((t) => searchable.includes(t));
      });
    }

    return rows;
  }, [fullRows, cadreFilter, cadreRows, rows, searchQuery, isServerSearchMode, serverSearchRows, headers]);

  const effectiveMatched = fullRows
    ? fullRows.length
    : cadreFilter !== "all" && cadreRows
      ? effectiveRows.length
      : matchedRows;

  // The OI (office id) column is intentionally hidden from the table and downloads;
  // it is only used for internal linking to the Post Sanctioned Cadre List.
  const visibleHeaders = useMemo(
    () => headers.filter((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") !== "oi"),
    [headers]
  );

  const oiHeader = useMemo(
    () => headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "oi") ?? null,
    [headers]
  );

  const sortedRows = useMemo(() => {
    if (!sortColumn) {
      return effectiveRows;
    }

    // Convert dd/mm/yyyy (and similar date strings) into yyyymmdd so dates
    // sort chronologically instead of lexically. Returns null for non-dates.
    const toSortableDate = (value: string): string | null => {
      const trimmed = value.trim();
      const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(trimmed);
      if (!match) {
        return null;
      }
      const day = match[1].padStart(2, "0");
      const month = match[2].padStart(2, "0");
      let year = match[3];
      if (year.length === 2) {
        const y = Number(year);
        year = String(y < 50 ? 2000 + y : 1900 + y);
      }
      return `${year}${month}${day}`;
    };

    const sorted = [...effectiveRows].sort((a, b) => {
      const rawA = a[sortColumn] ?? "";
      const rawB = b[sortColumn] ?? "";

      const dateA = toSortableDate(rawA);
      const dateB = toSortableDate(rawB);
      const bothDates = dateA !== null && dateB !== null;

      let comparison: number;
      if (bothDates) {
        comparison = dateA!.localeCompare(dateB!);
      } else {
        const numA = Number(rawA);
        const numB = Number(rawB);
        const bothNumeric =
          rawA.trim() !== "" &&
          rawB.trim() !== "" &&
          !Number.isNaN(numA) &&
          !Number.isNaN(numB);

        if (bothNumeric) {
          comparison = numA - numB;
        } else {
          comparison = String(rawA).localeCompare(String(rawB), "en", {
            numeric: true,
            sensitivity: "base",
          });
        }
      }

      return sortDirection === "asc" ? comparison : -comparison;
    });

    return sorted;
  }, [effectiveRows, sortColumn, sortDirection]);

  const displayRows = sortedRows;

  const columnWidths = useMemo(() => {
    const widthByHeader: Record<string, { percentage: number; minWidth: number }> = {
      sno: { percentage: 1, minWidth: 1 },
      name: { percentage: 12, minWidth: 70 },
      post: { percentage: 1, minWidth: 42 },
      linkno: { percentage: 1, minWidth: 1 },
      dob: { percentage: 1, minWidth: 1 },
      presentposting: { percentage: 20, minWidth: 150 },
      joiningatpresentposting: { percentage: 1, minWidth: 1 },
      mobile: { percentage: 1, minWidth: 1 },
    };

    return visibleHeaders.map((header) => {
      const normalizedHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      const explicitWidth = widthByHeader[normalizedHeader];
      if (explicitWidth) return explicitWidth;

      return { percentage: 1, minWidth: 1 };
    });
  }, [visibleHeaders]);

  const loadMoreRows = useCallback(() => {
    if (isInitialLoading || isServerSearchLoading || isLoadingMore) {
      return;
    }

    const now = Date.now();
    if (now - lastLoadTimeRef.current < LOAD_MORE_THROTTLE_MS) {
      return;
    }
    lastLoadTimeRef.current = now;

    // When sorting, we already have the full set in `fullRows`; just reveal more.
    const sourceRows = fullRows ?? rows;
    if (displayCount < sourceRows.length) {
      setDisplayCount((current) => Math.min(current + LOAD_MORE_SIZE, sourceRows.length));
      return;
    }

    // Nothing more to reveal and we already hold the full set for sorting.
    if (fullRows) {
      return;
    }

    if (isServerSearchMode && rows.length < matchedRows) {
      setIsServerSearchLoading(true);

      void (async () => {
        try {
          const data = await fetchRsacsRowsWithToast(searchQuery, rows.length, BACKGROUND_PREFETCH_SIZE);
          // Append new server rows but avoid duplicates (use `sno` as stable id or fallback to JSON)
          setServerSearchRows((current) => {
            const existing = current ?? [];
            const seen = new Set(existing.map((r) => String(r.sno ?? JSON.stringify(r))));
            const appended: typeof existing = [];
            for (const r of data.rows) {
              const key = String(r.sno ?? JSON.stringify(r));
              if (!seen.has(key)) {
                seen.add(key);
                appended.push(r);
              }
            }
            return [...existing, ...appended];
          });

          setServerSearchMatchedRows(data.matchedRows);
          setServerCounts(data.counts);
          setDisplayCount((current) => current + Math.min(LOAD_MORE_SIZE, data.rows.length));
        } catch {
          // noop
        } finally {
          setIsServerSearchLoading(false);
        }
      })();
      return;
    }

    if (!isServerSearchMode && rows.length < totalRows) {
      setIsLoadingMore(true);

      void (async () => {
        try {
          const fetchOffset = baseFetchOffsetRef.current;
          if (fetchOffset >= totalRows) {
            return;
          }

          const data = await fetchRsacsRowsWithToast("", fetchOffset, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) {
            return;
          }

          setAllRows((current) => [...current, ...data.rows]);
          setTotalRows(data.totalRows);
          setServerCounts(data.counts);
          setAllCounts(data.counts);
          baseFetchOffsetRef.current = fetchOffset + data.rows.length;
          setDisplayCount((current) => current + Math.min(LOAD_MORE_SIZE, data.rows.length));
        } catch {
          // noop
        } finally {
          setIsLoadingMore(false);
        }
      })();
    }
  }, [displayCount, isInitialLoading, isLoadingMore, isServerSearchLoading, isServerSearchMode, matchedRows, rows, searchQuery, totalRows, fetchRsacsRowsWithToast, fullRows]);

  useEffect(() => {
    const hasMoreToDisplay = displayCount < effectiveRows.length;
    const hasMoreToFetch = isServerSearchMode ? effectiveRows.length < effectiveMatched : effectiveRows.length < totalRows;

    if (isInitialLoading || isServerSearchLoading || isLoadingMore || !loadMoreRef.current || (!hasMoreToDisplay && !hasMoreToFetch)) {
      return;
    }

    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadMoreRows();
        }
      },
      {
        root: null,
        rootMargin: "400px 0px",
        threshold: 0,
      }
    );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [displayCount, isInitialLoading, isLoadingMore, isServerSearchLoading, isServerSearchMode, loadMoreRows, effectiveMatched, effectiveRows.length, totalRows]);

  useEffect(() => {
    const hasMoreToDisplay = displayCount < effectiveRows.length;
    const hasMoreToFetch = isServerSearchMode ? effectiveRows.length < effectiveMatched : effectiveRows.length < totalRows;

    if (isInitialLoading || isServerSearchLoading || isLoadingMore || (!hasMoreToDisplay && !hasMoreToFetch)) {
      return;
    }

    const maybeLoadMore = () => {
      const threshold = 2200;
      const distanceFromBottom = document.documentElement.scrollHeight - (window.innerHeight + window.scrollY);
      if (distanceFromBottom <= threshold) {
        loadMoreRows();
      }
    };

    window.addEventListener("scroll", maybeLoadMore, { passive: true });
    window.addEventListener("resize", maybeLoadMore);

    return () => {
      window.removeEventListener("scroll", maybeLoadMore);
      window.removeEventListener("resize", maybeLoadMore);
    };
  }, [displayCount, isInitialLoading, isLoadingMore, isServerSearchLoading, isServerSearchMode, loadMoreRows, effectiveMatched, effectiveRows.length, totalRows]);

  // When searching, show matched count only (totalRows can be misleading during server searches)
  const resultText = searchQuery || cadreFilter !== "all" ? `${effectiveMatched} results` : `${totalRows} rows`;

  const visibleRows = displayRows.slice(0, displayCount);

  const downloadExcel = useCallback(async () => {
    // Fetch all data if not already loaded
    let rowsToDownload = effectiveRows;
    
    // If we don't have all the data, fetch it
    if (rowsToDownload.length < totalRows && !isServerSearchMode && cadreFilter === "all") {
      try {
        const controller = new AbortController();
        const data = await fetchRsacsAllRows(controller.signal);
        rowsToDownload = data.rows;
      } catch {
        // Use what we have
      }
    }

    if (rowsToDownload.length === 0) {
      onShowToast?.("No data to download");
      return;
    }

    // Create worksheet with headers and data
    const ws = XLSX.utils.json_to_sheet(rowsToDownload, { header: visibleHeaders });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "RSACS Results");
    
    // Generate and download
    const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const blob = new Blob([wbout], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    a.download = `rsacs-results-${timestamp}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast?.("Excel file downloaded");
  }, [effectiveRows, totalRows, isServerSearchMode, cadreFilter, visibleHeaders, onShowToast]);

  const downloadPdf = useCallback(async () => {
    // Fetch all data if not already loaded
    let rowsToDownload = effectiveRows;
    
    // If we don't have all the data, fetch it
    if (rowsToDownload.length < totalRows && !isServerSearchMode && cadreFilter === "all") {
      try {
        const controller = new AbortController();
        const data = await fetchRsacsAllRows(controller.signal);
        rowsToDownload = data.rows;
      } catch {
        // Use what we have
      }
    }

    if (rowsToDownload.length === 0) {
      onShowToast?.("No data to download");
      return;
    }

    try {
      // Create PDF
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "pt",
        format: "a4",
      });

      // Add title
      doc.setFontSize(16);
      doc.setTextColor("#ea580c");
      doc.text("RSACS Cadre List Results", 40, 40);
      
      doc.setFontSize(10);
      doc.setTextColor("#000000");
      doc.text(`Total: ${rowsToDownload.length} rows`, 40, 60);

      // Prepare table data
      const head = [visibleHeaders];
      const body = rowsToDownload.map(row => 
        visibleHeaders.map(h => String(row[h] ?? "-"))
      );

      // Use autoTable for better formatting
      autoTable(doc, {
        head,
        body,
        startY: 80,
        theme: "grid",
        styles: {
          fontSize: 8,
          cellPadding: 4,
        },
        headStyles: {
          fillColor: [255, 247, 237],
          textColor: [0, 0, 0],
        },
        margin: { left: 40, right: 40 },
      });

      // Download
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      doc.save(`rsacs-results-${timestamp}.pdf`);
      onShowToast?.("PDF file downloaded");
    } catch {
      onShowToast?.("Failed to generate PDF");
    }
  }, [effectiveRows, totalRows, isServerSearchMode, cadreFilter, visibleHeaders, onShowToast]);

  const renderedRows = useMemo(
    () =>
      visibleRows.map((row, rowIndex) => (
        <tr
          key={`${rowIndex}-${row.sno ?? rowIndex}`}
          className="border-b border-orange-100 transition-colors duration-150 last:border-b-0 hover:bg-orange-50/60 dark:border-orange-900/60 dark:hover:bg-orange-950/30"
        >
          {visibleHeaders.map((header, idx) => {
            const normalizedHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
            const raw = row[header] ?? "-";
            const displayValue: string | number = raw;
            const oiValue = oiHeader ? String(row[oiHeader] ?? "").trim() : "";
            const officeHref =
              normalizedHeader === "presentposting" && oiValue
                ? `/articles/post-sanctioned?oi=${encodeURIComponent(oiValue)}`
                : null;
            const isPresentPosting = normalizedHeader === "presentposting";
            const isJoiningPresentPosting =
              normalizedHeader === "joiningatpresentposting" ||
              normalizedHeader.includes("joiningpresentposting");
            const isPostingEditCell = isPresentPosting || isJoiningPresentPosting;

            return (
              <td
                key={`${rowIndex}-${header}`}
                className="border-r border-orange-100 px-1.5 py-1 align-top overflow-hidden text-slate-900 last:border-r-0 dark:border-orange-900/60 dark:text-slate-100 sm:px-3 sm:py-1.5"
                style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
                onContextMenu={isPostingEditCell ? (event) => {
                  event.preventDefault();
                  const rect = event.currentTarget.getBoundingClientRect();
                  openDepartmentModal(row, {
                    clientX: event.clientX,
                    clientY: event.clientY,
                    clientWidth: rect.width,
                    clientHeight: rect.height,
                  });
                } : undefined}
                onTouchStart={isPostingEditCell ? (event) => {
                  longPressTriggeredRef.current = false;
                  if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                  const touch = event.touches[0];
                  const rect = event.currentTarget.getBoundingClientRect();
                  longPressTimerRef.current = setTimeout(() => {
                    longPressTriggeredRef.current = true;
                    openDepartmentModal(row, {
                      clientX: touch?.clientX ?? 0,
                      clientY: touch?.clientY ?? 0,
                      clientWidth: rect.width,
                      clientHeight: rect.height,
                    });
                    if (navigator.vibrate) navigator.vibrate(30);
                  }, 550);
                } : undefined}
                onTouchMove={isPostingEditCell ? () => {
                  if (longPressTimerRef.current) {
                    clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                } : undefined}
                onTouchEnd={isPostingEditCell ? (event) => {
                  if (longPressTimerRef.current) {
                    clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                  if (longPressTriggeredRef.current) event.preventDefault();
                } : undefined}
              >
                {officeHref ? (
                  <Link
                    href={officeHref}
                    title="View this office in the Post Sanctioned Cadre List"
                    className="underline-offset-2 hover:underline"
                  >
                    {displayValue as string}
                  </Link>
                ) : normalizedHeader === "post" ? (
                  <span className="whitespace-nowrap">{displayValue as string}</span>
                ) : (
                  (displayValue as string)
                )}
              </td>
            );
          })}
        </tr>
      )),
    [columnWidths, oiHeader, openDepartmentModal, visibleHeaders, visibleRows]
  );

  return (
    <section className="not-prose mx-1 rounded-lg border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 px-1 py-3 shadow-lg shadow-orange-100 dark:border-orange-900/70 dark:from-orange-950 dark:via-slate-950 dark:to-amber-950 dark:shadow-black/30">
      {departmentModal ? (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[70] bg-slate-950/50"
            style={{ animation: "modal-fade 140ms cubic-bezier(.2,.75,.25,1) both" }}
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setDepartmentModal(null);
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="department-update-title"
            ref={departmentModalRef}
            className="department-modal-panel fixed left-0 top-0 z-[71] w-[min(22rem,calc(100vw-1rem))] max-h-[min(85dvh,calc(100dvh-1rem))] flex-col overflow-hidden rounded-2xl border border-orange-200 bg-white shadow-2xl dark:border-orange-800 dark:bg-slate-900"
            style={{
              animation: "modal-pop 160ms cubic-bezier(.2,.75,.25,1) both",
              transformOrigin: isMobileViewport ? "center" : "top left",
              ...(isMobileViewport
                ? {
                    left: "50%",
                    top: "50%",
                    transform: "translate(-50%, -50%)",
                    width: `min(340px, calc(100vw - ${MODAL_MARGIN * 2}px))`,
                  }
                : {
                    left: `${departmentModalPosition.x}px`,
                    top: `${departmentModalPosition.y}px`,
                    width: `min(340px, calc(100vw - ${MODAL_MARGIN * 2}px))`,
                  }),
            }}
          >
            <div className="shrink-0 border-b border-orange-100 px-4 py-3 dark:border-orange-900/60">
              <h2 id="department-update-title" className="font-bold text-slate-900 dark:text-slate-100">
                Update Posting Details
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {departmentModal.name ? `${departmentModal.name} - ` : ""}
                S.No. {departmentModal.serialNumber || "N/A"}
              </p>
            </div>
            <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Joining Date at Present Posting <span className="font-normal">(Optional)</span>
                </span>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(event) => setJoiningDate(event.target.value)}
                  min="1900-01-01"
                  max="2099-12-31"
                  className="w-full rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Saved as DD/MM/YYYY. Leave unchanged if the joining date is correct.
                </span>
              </label>
              <input
                autoFocus
                value={departmentSearch}
                onChange={(event) => setDepartmentSearch(event.target.value)}
                placeholder="Required: Search department or office..."
                className="w-full rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {departmentLoading ? (
                <div className="max-h-72 overflow-y-auto rounded-lg border border-orange-100 dark:border-orange-900/60">
                  {/* Skeleton items to reserve space while loading */}
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="border-b border-orange-100 px-3 py-2 last:border-b-0 dark:border-orange-900/60">
                      <div className="h-5 w-3/4 bg-orange-100/50 dark:bg-orange-900/30 rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : departmentError ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {departmentError}
                </p>
              ) : pendingDepartmentRequest ? (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                  <input
                    type="checkbox"
                    checked={requestUpdateChecked}
                    onChange={(event) => setRequestUpdateChecked(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-amber-400 text-orange-600 focus:ring-orange-500"
                  />
                  <span>
                    A request is already pending for this person.
                    Check this box only if you want to replace it with an updated request.
                  </span>
                </label>
              ) : (
                <div className="max-h-72 overflow-y-auto rounded-lg border border-orange-100 dark:border-orange-900/60">
                  {departmentOptions
                    .filter((option) => {
                      const query = departmentSearch.trim().toLowerCase();
                      return !query || query.split(/\s+/).every((token) => option.toLowerCase().includes(token));
                    })
                    .map((option) => (
                      <button
                        key={option}
                        type="button"
                        disabled={departmentSubmitting}
                        onClick={() => {
                          setSelectedDepartment(option);
                          setDepartmentSearch(option);
                        }}
                        className={`block w-full border-b border-orange-100 px-3 py-2 text-left text-sm last:border-b-0 disabled:opacity-60 dark:border-orange-900/60 ${
                          selectedDepartment === option
                            ? "bg-orange-100 font-semibold text-orange-900 dark:bg-orange-950/50 dark:text-orange-200"
                            : "text-slate-800 hover:bg-orange-50 dark:text-slate-100 dark:hover:bg-orange-950/30"
                        }`}
                      >
                        {option}
                      </button>
                    ))}
                </div>
              )}
            </div>
            <div className="flex shrink-0 flex-col sm:flex-row sm:justify-end gap-2 border-t border-orange-100 px-4 sm:px-4 py-2 sm:py-3 dark:border-orange-900/60">
              <button
                type="button"
                onClick={() => void submitDepartmentUpdate()}
                disabled={
                  departmentSubmitting ||
                  pendingDepartmentLoading ||
                  Boolean(pendingDepartmentRequest && !requestUpdateChecked)
                }
                className="w-full sm:w-auto rounded-md bg-orange-600 px-3 py-1.5 sm:px-4 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
              >
                {departmentSubmitting ? "Submitting..." : "Submit Update Request"}
              </button>
              <button
                type="button"
                onClick={() => setDepartmentModal(null)}
                disabled={departmentSubmitting}
                className="w-full sm:w-auto rounded-md border border-slate-300 px-3 py-1.5 sm:px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </ModalPortal>
      ) : null}
      <div className="mb-3 flex flex-col gap-1 sm:mb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold text-orange-700 dark:text-orange-300 sm:text-xl max-[1024px]:landscape:text-base">
            {sheetName}
          </h2>
          <span className="rounded-full border border-orange-200 bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/70 dark:text-orange-200">
            {totalRows}
          </span>
        </div>
        <div className="flex flex-row flex-nowrap gap-1 overflow-x-auto justify-end">
          <button
            type="button"
            onClick={copySearchLink}
            className="inline-flex items-center justify-center rounded-md border border-orange-300 bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-800 transition hover:bg-orange-200 dark:border-orange-700 dark:bg-orange-950/70 dark:text-orange-200 dark:hover:bg-orange-900/70 sm:px-3 sm:py-1 sm:text-xs lg:px-4 lg:py-1.5 lg:text-sm"
            aria-label="Copy link to current search results"
            title="Copy link to current search results"
          >
            <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5 lg:h-4 lg:w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2h-2m8-8h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V8a2 2 0 012-2h2M8 8V6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6a2 2 0 012-2h2" />
            </svg>
            <span className="ml-0.5">Copy</span>
          </button>
          <button
            type="button"
            onClick={downloadExcel}
            className="inline-flex items-center justify-center rounded-md border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 transition hover:bg-emerald-200 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200 dark:hover:bg-emerald-900/70 sm:px-3 sm:py-1 sm:text-xs lg:px-4 lg:py-1.5 lg:text-sm"
            aria-label="Download Excel of current results"
            title="Download Excel"
          >
            <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5 lg:h-4 lg:w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5l2 2h5a2 2 0 012 2v11a2 2 0 01-2 2z" />
            </svg>
            <span className="ml-0.5">Excel</span>
          </button>
          <button
            type="button"
            onClick={downloadPdf}
            className="inline-flex items-center justify-center rounded-md border border-indigo-300 bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800 transition hover:bg-indigo-200 dark:border-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200 dark:hover:bg-indigo-900/70 sm:px-3 sm:py-1 sm:text-xs lg:px-4 lg:py-1.5 lg:text-sm"
            aria-label="Download PDF of current results"
            title="Download PDF"
          >
            <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5 lg:h-4 lg:w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.828a2 2 0 00-.586-1.414l-4.828-4.828A2 2 0 0012.172 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            <span className="ml-0.5">PDF</span>
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-2">
        <input
          type="text"
          placeholder="Search by name, link no, post, mobile..."
          value={searchInput}
          onChange={(event) => {
            const nextValue = event.target.value;
            setSearchInput(nextValue);
          }}
          className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-500 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-900/70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400 sm:px-4 sm:py-2.5 sm:text-base max-[1024px]:landscape:text-sm"
        />
        <div className="grid grid-cols-3 gap-1.5 text-center text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-4 sm:gap-2">
          <button
            type="button"
            onClick={() => selectCadre("all")}
            aria-pressed={cadreFilter === "all"}
            className={`col-span-3 rounded-lg border px-2 py-1 text-center text-[11px] transition sm:col-span-1 sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "all" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}
          >
            Rows: <span className="font-semibold">{resultText}</span>
          </button>
          <button
            type="button"
            onClick={() => selectCadre("aao1")}
            aria-pressed={cadreFilter === "aao1"}
            className={`rounded-lg border px-2 py-1 text-[11px] text-center transition sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "aao1" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}
          >
            AAO-I: <span className="font-semibold">{counts.aao1}</span>
          </button>
          <button
            type="button"
            onClick={() => selectCadre("aao2")}
            aria-pressed={cadreFilter === "aao2"}
            className={`rounded-lg border px-2 py-1 text-[11px] text-center transition sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "aao2" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}
          >
            AAO-II: <span className="font-semibold">{counts.aao2}</span>
          </button>
          <button
            type="button"
            onClick={() => selectCadre("jra")}
            aria-pressed={cadreFilter === "jra"}
            className={`rounded-lg border px-2 py-1 text-[11px] text-center transition sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "jra" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}
          >
            JRA: <span className="font-semibold">{counts.jra}</span>
          </button>
        </div>
        {isPreloadingData ? (
          <p className="text-[11px] font-medium text-orange-700 dark:text-orange-300">
            Loading more rows in the background for faster search...
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : isInitialLoading ? (
        <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
          <table className="w-full border-collapse text-[11px] sm:text-sm" style={{ tableLayout: "auto" }}>
            <thead className="sticky top-0 z-10 bg-orange-100/90 backdrop-blur dark:bg-orange-950/80">
              <tr className="border-b border-orange-200 dark:border-orange-900/70">
                <th className="px-3 py-2 text-left font-semibold text-slate-700 dark:text-slate-200">Name</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700 dark:text-slate-200">Post</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700 dark:text-slate-200">Present Posting</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 8 }).map((_, idx) => (
                <tr key={idx} className="border-b border-orange-100 dark:border-orange-900/60">
                  <td className="px-3 py-2">
                    <div className="h-3 w-32 animate-pulse rounded bg-orange-100 dark:bg-orange-900/50" />
                  </td>
                  <td className="px-3 py-2">
                    <div className="h-3 w-20 animate-pulse rounded bg-orange-100 dark:bg-orange-900/50" />
                  </td>
                  <td className="px-3 py-2">
                    <div className="h-3 w-40 animate-pulse rounded bg-orange-100 dark:bg-orange-900/50" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : headers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No sheets found in the RSACS Excel files.
        </p>
      ) : rows.length === 0 && searchInput.trim() === "" ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No results found for &quot;{searchInput}&quot;
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
            <table data-motion-disabled className="w-full border-collapse text-[11px] max-[1024px]:landscape:text-[11px] sm:text-sm" style={{ tableLayout: "auto" }}>
              <thead className="sticky top-0 z-10 bg-orange-100/90 backdrop-blur dark:bg-orange-950/80">
                <tr className="border-b border-orange-200 dark:border-orange-900/70">
                  {visibleHeaders.map((header, idx) => {
                    const isSorted = sortColumn === header;
                    const sortIndicator = isSorted ? (sortDirection === "asc" ? " ▲" : " ▼") : "";
                    return (
                      <th
                        key={header}
                        className="border-r border-orange-200 px-1.5 py-1.5 text-center font-semibold overflow-hidden whitespace-normal break-words text-slate-900 last:border-r-0 dark:border-orange-900/70 dark:text-slate-100 sm:px-3 sm:py-2"
                        style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
                      >
                        <button
                          type="button"
                          onClick={() => handleSort(header)}
                          className="inline-flex w-full items-center justify-center gap-1 text-center font-semibold text-slate-900 transition-colors hover:text-orange-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-100 dark:hover:text-orange-300"
                          aria-label={`Sort by ${header}${isSorted ? `, currently ${sortDirection === "asc" ? "ascending" : "descending"}` : ""}`}
                        >
                          <span className="break-words">{header}</span>
                          <span aria-hidden="true" className={isSorted ? "text-orange-600 dark:text-orange-300" : "text-slate-400 dark:text-slate-500"}>
                            {isSorted ? sortIndicator : " ↕"}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>{renderedRows}</tbody>
            </table>
          </div>
          <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 animate-in fade-in-0 duration-300">
            <p>
              Showing {Math.min(displayCount, effectiveMatched)} / {effectiveMatched} rows
            </p>
            <div ref={loadMoreRef} className="h-4" aria-hidden="true" />
            {(displayCount < effectiveRows.length || (isServerSearchMode ? effectiveRows.length < effectiveMatched : effectiveRows.length < totalRows)) && (
              <p className="animate-pulse">Loading more rows...</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
