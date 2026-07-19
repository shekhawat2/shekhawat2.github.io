"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type PostSanctionedRow = Record<string, string>;

type ApiResponse = {
  name: string;
  headers: string[];
  displayHeaders: string[];
  rows: PostSanctionedRow[];
  totalRows: number;
  matchedRows: number;
};

const DISPLAY_INITIAL = 16;
const LOAD_MORE_SIZE = 30;
const BACKGROUND_PREFETCH_SIZE = 24;
const SEARCH_DEBOUNCE_MS = 200;
const MIN_SEARCH_CHARS = 2;
const LOAD_MORE_THROTTLE_MS = 200;

const DISPLAY_HEADER_NAMES: Record<string, string> = {
  sno: "S.No.",
  office_id: "Office ID",
  office: "Office / Department / Place / District",
  sanctioned_aao1: "AAO I",
  sanctioned_aao2: "AAO II",
  sanctioned_jra: "Jr. Acct.",
  sanctioned_total: "Sanctioned Total",
  posted_aao1: "AAO I",
  posted_aao2: "AAO II",
  posted_jra: "JRA",
  posted_total: "Posted Total",
};

async function fetchRows(
  query: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
): Promise<ApiResponse> {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });

  if (query) {
    params.set("q", query);
  }

  const response = await fetch(`/api/postsanctioned?${params.toString()}`, {
    cache: query ? "default" : "force-cache",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new Error("Failed to load post sanctioned data.");
  }

  return response.json() as Promise<ApiResponse>;
}

export default function PostSanctionedClient() {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [displayHeaders, setDisplayHeaders] = useState<string[]>([]);
  const [allRows, setAllRows] = useState<PostSanctionedRow[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [matchedRows, setMatchedRows] = useState(0);
  const [displayCount, setDisplayCount] = useState(0);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [toast, setToast] = useState<{ message: string } | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLoadTimeRef = useRef(0);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const baseFetchOffsetRef = useRef(0);

  const showToast = useCallback((message: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToast({ message });
    toastTimeoutRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => { if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current); };
  }, []);

  // Debounce user input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearchQuery(searchInput.trim().toLowerCase());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const useServerSearch = searchQuery.length >= MIN_SEARCH_CHARS;

  // Initial load
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchRows("", 0, DISPLAY_INITIAL);
        if (cancelled) return;
        setHeaders(data.headers);
        setDisplayHeaders(data.displayHeaders);
        setAllRows(data.rows);
        setTotalRows(data.totalRows);
        setMatchedRows(data.matchedRows);
        setDisplayCount(Math.min(DISPLAY_INITIAL, data.rows.length));
        baseFetchOffsetRef.current = data.rows.length;
        setError(null);
      } catch (err) {
        if (!cancelled) setError((err as Error)?.message || "Failed to load data");
      } finally {
        if (!cancelled) setIsInitialLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Server search
  useEffect(() => {
    if (!useServerSearch) {
      setDisplayCount(Math.min(DISPLAY_INITIAL, allRows.length));
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchRows(searchQuery, 0, BACKGROUND_PREFETCH_SIZE);
        if (cancelled) return;
        setAllRows(data.rows);
        setTotalRows(data.totalRows);
        setMatchedRows(data.matchedRows);
        baseFetchOffsetRef.current = data.rows.length;
        setDisplayCount(Math.min(DISPLAY_INITIAL, data.rows.length));
      } catch { /* noop */ }
    })();
    return () => { cancelled = true; };
  }, [searchQuery, useServerSearch, allRows.length]);

  // Local filtering when not using server search
  const filteredRows = useMemo(() => {
    if (useServerSearch) return allRows;
    if (!searchQuery) return allRows;

    const tokens = searchQuery.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return allRows;

    return allRows.filter((row) => {
      const searchable = Object.values(row).join(" ").toLowerCase();
      return tokens.every((token) => searchable.includes(token));
    });
  }, [allRows, searchQuery, useServerSearch]);

  const effectiveMatched = useServerSearch ? matchedRows : filteredRows.length;

  // Sort
  const sortedRows = useMemo(() => {
    if (!sortColumn) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      const rawA = a[sortColumn] ?? "";
      const rawB = b[sortColumn] ?? "";
      const numA = Number(rawA);
      const numB = Number(rawB);
      const bothNumeric = rawA.trim() !== "" && rawB.trim() !== "" && !Number.isNaN(numA) && !Number.isNaN(numB);
      let comparison: number;
      if (bothNumeric) {
        comparison = numA - numB;
      } else {
        comparison = String(rawA).localeCompare(String(rawB), "en", { numeric: true, sensitivity: "base" });
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [filteredRows, sortColumn, sortDirection]);

  const handleSort = useCallback((header: string) => {
    if (sortColumn === header) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(header);
      setSortDirection("asc");
    }
  }, [sortColumn]);

  const visibleRows = sortedRows.slice(0, displayCount);

  // Progressive load from server
  const loadMoreRows = useCallback(() => {
    if (isInitialLoading || isLoadingMore) return;

    const now = Date.now();
    if (now - lastLoadTimeRef.current < LOAD_MORE_THROTTLE_MS) return;
    lastLoadTimeRef.current = now;

    // If we still have locally-loaded rows to reveal, just increase display count
    if (displayCount < filteredRows.length) {
      setDisplayCount((current) => Math.min(current + LOAD_MORE_SIZE, filteredRows.length));
      return;
    }

    // Otherwise fetch more from server (only when not searching)
    if (!useServerSearch && allRows.length < totalRows) {
      const fetchOffset = baseFetchOffsetRef.current;
      if (fetchOffset >= totalRows) return;

      setIsLoadingMore(true);
      void (async () => {
        try {
          const data = await fetchRows("", fetchOffset, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) return;
          setAllRows((current) => [...current, ...data.rows]);
          setTotalRows(data.totalRows);
          baseFetchOffsetRef.current = fetchOffset + data.rows.length;
          setDisplayCount((current) => current + Math.min(LOAD_MORE_SIZE, data.rows.length));
        } catch { /* noop */ }
        finally { setIsLoadingMore(false); }
      })();
    }

    // For server search, fetch more matched rows
    if (useServerSearch && allRows.length < matchedRows) {
      setIsLoadingMore(true);
      void (async () => {
        try {
          const data = await fetchRows(searchQuery, allRows.length, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) return;
          setAllRows((current) => [...current, ...data.rows]);
          setMatchedRows(data.matchedRows);
          setDisplayCount((current) => current + Math.min(LOAD_MORE_SIZE, data.rows.length));
        } catch { /* noop */ }
        finally { setIsLoadingMore(false); }
      })();
    }
  }, [isInitialLoading, isLoadingMore, displayCount, filteredRows.length, allRows.length, totalRows, useServerSearch, searchQuery, matchedRows]);

  // Intersection observer
  useEffect(() => {
    const hasMoreToDisplay = displayCount < filteredRows.length;
    const hasMoreToFetch = useServerSearch ? allRows.length < matchedRows : allRows.length < totalRows;
    if (isInitialLoading || isLoadingMore || !loadMoreRef.current || (!hasMoreToDisplay && !hasMoreToFetch)) return;

    const sentinel = loadMoreRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) loadMoreRows(); },
      { root: null, rootMargin: "400px 0px", threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [displayCount, isInitialLoading, isLoadingMore, loadMoreRows, filteredRows.length, allRows.length, totalRows, useServerSearch, matchedRows]);

  // Scroll listener
  useEffect(() => {
    const hasMoreToDisplay = displayCount < filteredRows.length;
    const hasMoreToFetch = useServerSearch ? allRows.length < matchedRows : allRows.length < totalRows;
    if (isInitialLoading || isLoadingMore || (!hasMoreToDisplay && !hasMoreToFetch)) return;

    const maybeLoadMore = () => {
      const threshold = 2200;
      const distanceFromBottom = document.documentElement.scrollHeight - (window.innerHeight + window.scrollY);
      if (distanceFromBottom <= threshold) loadMoreRows();
    };
    window.addEventListener("scroll", maybeLoadMore, { passive: true });
    window.addEventListener("resize", maybeLoadMore);
    return () => {
      window.removeEventListener("scroll", maybeLoadMore);
      window.removeEventListener("resize", maybeLoadMore);
    };
  }, [displayCount, isInitialLoading, isLoadingMore, loadMoreRows, filteredRows.length, allRows.length, totalRows, useServerSearch, matchedRows]);

  // Background prefetch when getting close to the end
  useEffect(() => {
    if (displayCount <= DISPLAY_INITIAL) return;
    const remainingBuffered = filteredRows.length - displayCount;
    if (remainingBuffered > LOAD_MORE_SIZE * 2) return;
    if (isInitialLoading || isLoadingMore) return;

    if (!useServerSearch && allRows.length < totalRows) {
      const fetchOffset = baseFetchOffsetRef.current;
      if (fetchOffset >= totalRows) return;
      setIsLoadingMore(true);
      void (async () => {
        try {
          const data = await fetchRows("", fetchOffset, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) return;
          setAllRows((current) => [...current, ...data.rows]);
          setTotalRows(data.totalRows);
          baseFetchOffsetRef.current = fetchOffset + data.rows.length;
        } catch { /* noop */ }
        finally { setIsLoadingMore(false); }
      })();
    }

    if (useServerSearch && allRows.length < matchedRows) {
      setIsLoadingMore(true);
      void (async () => {
        try {
          const data = await fetchRows(searchQuery, allRows.length, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) return;
          setAllRows((current) => [...current, ...data.rows]);
          setMatchedRows(data.matchedRows);
        } catch { /* noop */ }
        finally { setIsLoadingMore(false); }
      })();
    }
  }, [displayCount, isInitialLoading, isLoadingMore, filteredRows.length, allRows.length, totalRows, useServerSearch, searchQuery, matchedRows]);

  const downloadExcel = useCallback(async () => {
    if (filteredRows.length === 0) { showToast("No data to download"); return; }
    let rowsToDownload = filteredRows;
    if (rowsToDownload.length < totalRows && !searchQuery) {
      try {
        const response = await fetch("/api/postsanctioned?all=1");
        const data = (await response.json()) as ApiResponse;
        rowsToDownload = data.rows;
      } catch { /* use what we have */ }
    }
    const wsData = rowsToDownload.map((row) => {
      const obj: Record<string, string> = {};
      headers.forEach((h) => { obj[DISPLAY_HEADER_NAMES[h] || h] = row[h] ?? ""; });
      return obj;
    });
    const ws = XLSX.utils.json_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Post Sanctioned Results");
    const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const blob = new Blob([wbout], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `post-sanctioned-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Excel file downloaded");
  }, [filteredRows, totalRows, searchQuery, headers, showToast]);

  const downloadPdf = useCallback(async () => {
    if (filteredRows.length === 0) { showToast("No data to download"); return; }
    let rowsToDownload = filteredRows;
    if (rowsToDownload.length < totalRows && !searchQuery) {
      try {
        const response = await fetch("/api/postsanctioned?all=1");
        const data = (await response.json()) as ApiResponse;
        rowsToDownload = data.rows;
      } catch { /* use what we have */ }
    }
    try {
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      doc.setFontSize(16); doc.setTextColor("#ea580c");
      doc.text("Post Sanctioned Cadre List Results", 40, 40);
      doc.setFontSize(10); doc.setTextColor("#000000");
      doc.text(`Total: ${rowsToDownload.length} rows`, 40, 60);
      const displayNames = headers.map((h) => DISPLAY_HEADER_NAMES[h] || h);
      autoTable(doc, {
        head: [displayNames],
        body: rowsToDownload.map((row) => headers.map((h) => String(row[h] ?? "-"))),
        startY: 80, theme: "grid",
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [255, 247, 237], textColor: [0, 0, 0] },
        margin: { left: 40, right: 40 },
      });
      doc.save(`post-sanctioned-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.pdf`);
      showToast("PDF file downloaded");
    } catch { showToast("Failed to generate PDF"); }
  }, [filteredRows, totalRows, searchQuery, headers, showToast]);

  const columnWidths = useMemo(() => {
    const defs: Record<string, { percentage: number; minWidth: number }> = {
      sno: { percentage: 1, minWidth: 1 },
      office_id: { percentage: 1, minWidth: 1 },
      office: { percentage: 30, minWidth: 200 },
      sanctioned_aao1: { percentage: 1, minWidth: 1 },
      sanctioned_aao2: { percentage: 1, minWidth: 1 },
      sanctioned_jra: { percentage: 1, minWidth: 1 },
      sanctioned_total: { percentage: 1, minWidth: 1 },
      posted_aao1: { percentage: 1, minWidth: 1 },
      posted_aao2: { percentage: 1, minWidth: 1 },
      posted_jra: { percentage: 1, minWidth: 1 },
      posted_total: { percentage: 1, minWidth: 1 },
    };
    return headers.map((h) => defs[h.toLowerCase().replace(/[^a-z0-9]/g, "")] || { percentage: 1, minWidth: 1 });
  }, [headers]);

  const renderedRows = useMemo(
    () => visibleRows.map((row, rowIndex) => (
      <tr key={`${rowIndex}-${row.sno ?? rowIndex}`} className="border-b border-sky-100 transition-colors duration-150 last:border-b-0 hover:bg-sky-50/60 dark:border-sky-900/60 dark:hover:bg-sky-950/30">
        {headers.map((header, idx) => {
          const raw = row[header] ?? "-";
          const isNumeric = header.startsWith("sanctioned_") || header.startsWith("posted_");
          return (
            <td
              key={`${rowIndex}-${header}`}
              className={`border-r border-sky-100 px-1.5 py-1 align-top overflow-hidden text-slate-900 last:border-r-0 dark:border-sky-900/60 dark:text-slate-100 sm:px-3 sm:py-1.5 ${isNumeric ? "text-center" : ""}`}
              style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
            >
              {header === "office" ? (
                <span className="text-xs leading-tight">{raw as string}</span>
              ) : (
                <span className="whitespace-nowrap">{raw as string}</span>
              )}
            </td>
          );
        })}
      </tr>
    )),
    [columnWidths, headers, visibleRows]
  );

  return (
    <article className="w-full max-w-none px-0 py-3">
      <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
        <h1 className="bg-gradient-to-r from-sky-600 via-teal-500 to-cyan-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-sky-300 dark:via-teal-200 dark:to-cyan-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
          Post Sanctioned Cadre List
        </h1>
        <p className="bg-gradient-to-r from-sky-600 via-teal-500 to-cyan-500 bg-clip-text text-lg font-semibold text-transparent dark:from-sky-300 dark:via-teal-200 dark:to-cyan-300 sm:flex-shrink-0">
          (Sanctioned vs Posted)
        </p>
      </div>
      <p className="mb-1 text-sm text-slate-600 dark:text-slate-400">
        Search and explore the sanctioned vs posted cadre positions across departments.
      </p>
      <div className="mb-1 flex flex-row items-center gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-400 flex-shrink-0">
          <span className="font-medium">Source:</span> files/postsanctioned
        </p>
        {toast ? (
          <div className="animate-pulse rounded-full border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300 px-2 py-1 text-[11px] font-semibold shadow-sm">
            {toast.message}
          </div>
        ) : (
          <div className="h-6" aria-hidden="true" />
        )}
        <div className="flex-1" />
        <div className="flex flex-row flex-nowrap gap-1 overflow-x-auto justify-end">
          <button type="button" onClick={downloadExcel}
            className="inline-flex items-center justify-center rounded-md border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 transition hover:bg-emerald-200 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200 dark:hover:bg-emerald-900/70 sm:px-3 sm:py-1 sm:text-xs lg:px-4 lg:py-1.5 lg:text-sm"
            aria-label="Download Excel" title="Download Excel">
            <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5 lg:h-4 lg:w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5l2 2h5a2 2 0 012 2v11a2 2 0 01-2 2z" /></svg>
            <span className="ml-0.5">Excel</span>
          </button>
          <button type="button" onClick={downloadPdf}
            className="inline-flex items-center justify-center rounded-md border border-indigo-300 bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800 transition hover:bg-indigo-200 dark:border-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200 dark:hover:bg-indigo-900/70 sm:px-3 sm:py-1 sm:text-xs lg:px-4 lg:py-1.5 lg:text-sm"
            aria-label="Download PDF" title="Download PDF">
            <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5 lg:h-4 lg:w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.828a2 2 0 00-.586-1.414l-4.828-4.828A2 2 0 0012.172 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
            <span className="ml-0.5">PDF</span>
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-2">
        <input
          type="text"
          placeholder="Search by office ID, department, place, district..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="w-full rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-500 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-sky-900/70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400 sm:px-4 sm:py-2.5 sm:text-base"
        />
      </div>

      <div className="mb-3 flex flex-col gap-1 sm:mb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold text-sky-700 dark:text-sky-300 sm:text-xl">
            Post Sanctioned Cadre
          </h2>
          <span className="rounded-full border border-sky-200 bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:border-sky-900/70 dark:bg-sky-950/70 dark:text-sky-200">
            {totalRows}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-sky-200 bg-white shadow-sm dark:border-sky-900/70 dark:bg-slate-900/90">
        <table className="w-full border-collapse text-[11px] sm:text-sm" style={{ tableLayout: "auto" }}>
          <thead className="sticky top-0 z-10">
            <tr className="bg-sky-100/90 backdrop-blur dark:bg-sky-950/80 border-b border-sky-200 dark:border-sky-900/70">
              <th colSpan={3} className="border-r border-sky-200 px-1.5 py-1 text-center text-xs font-bold text-slate-700 dark:border-sky-900/70 dark:text-slate-200 sm:px-3 sm:py-1.5">Office Details</th>
              <th colSpan={4} className="border-r border-sky-200 px-1.5 py-1 text-center text-xs font-bold text-sky-700 dark:border-sky-900/70 dark:text-sky-300">Sanctioned</th>
              <th colSpan={4} className="px-1.5 py-1 text-center text-xs font-bold text-teal-700 dark:text-teal-300">Posted</th>
            </tr>
            <tr className="bg-sky-50/90 backdrop-blur dark:bg-sky-950/60 border-b border-sky-200 dark:border-sky-900/70">
              {headers.map((header, idx) => {
                const isSorted = sortColumn === header;
                const si = isSorted ? (sortDirection === "asc" ? " ▲" : " ▼") : "";
                return (
                  <th key={header}
                    className="border-r border-sky-200 px-1.5 py-1.5 text-center font-semibold overflow-hidden whitespace-normal break-words text-slate-900 last:border-r-0 dark:border-sky-900/70 dark:text-slate-100 sm:px-3 sm:py-2"
                    style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}>
                    <button type="button" onClick={() => handleSort(header)}
                      className="inline-flex w-full items-center justify-center gap-1 text-center font-semibold text-slate-900 transition-colors hover:text-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-slate-100 dark:hover:text-sky-300">
                      <span className="break-words">{displayHeaders[idx]}</span>
                      <span aria-hidden="true" className={isSorted ? "text-sky-600 dark:text-sky-300" : "text-slate-400 dark:text-slate-500"}>{isSorted ? si : " ↕"}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {error ? (
              <tr><td colSpan={headers.length} className="p-4 text-center text-red-600 dark:text-red-400">{error}</td></tr>
            ) : isInitialLoading ? (
              <tr><td colSpan={headers.length} className="p-8 text-center text-slate-500 dark:text-slate-400">
                <div className="flex items-center justify-center gap-2">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-sky-500 border-t-transparent" /> Loading...
                </div>
              </td></tr>
            ) : headers.length === 0 ? (
              <tr><td colSpan={11} className="p-4 text-center text-slate-500 dark:text-slate-400">No data found.</td></tr>
            ) : visibleRows.length === 0 ? (
              <tr><td colSpan={headers.length} className="p-4 text-center text-slate-500 dark:text-slate-400">No results found.</td></tr>
            ) : renderedRows}
          </tbody>
        </table>
      </div>

      <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 animate-in fade-in-0 duration-300">
        <p>Showing {displayCount} / {effectiveMatched} rows</p>
        <div ref={loadMoreRef} className="h-4" aria-hidden="true" />
        {(displayCount < filteredRows.length || (useServerSearch ? allRows.length < matchedRows : allRows.length < totalRows)) && (
          <p className="animate-pulse">Loading more rows...</p>
        )}
      </div>
    </article>
  );
}