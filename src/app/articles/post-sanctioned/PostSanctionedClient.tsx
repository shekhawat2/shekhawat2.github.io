"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type PostSanctionedRow = Record<string, string>;

type CadreFilter = "all" | "aao1" | "aao2" | "jra";

const DISPLAY_INITIAL = 16;
const LOAD_MORE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 200;
const LOAD_MORE_THROTTLE_MS = 200;

function getCadreFilterKey(row: PostSanctionedRow): CadreFilter | "all" {
  const s1 = Number(row.sanctioned_aao1) || 0;
  const s2 = Number(row.sanctioned_aao2) || 0;
  const sj = Number(row.sanctioned_jra) || 0;
  if (s1 > 0) return "aao1";
  if (s2 > 0) return "aao2";
  if (sj > 0) return "jra";
  const p1 = Number(row.posted_aao1) || 0;
  const p2 = Number(row.posted_aao2) || 0;
  const pj = Number(row.posted_jra) || 0;
  if (p1 > 0) return "aao1";
  if (p2 > 0) return "aao2";
  if (pj > 0) return "jra";
  return "all";
}

export default function PostSanctionedClient() {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [displayHeaders, setDisplayHeaders] = useState<string[]>([]);
  const [allRows, setAllRows] = useState<PostSanctionedRow[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [displayCount, setDisplayCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [toast, setToast] = useState<{ message: string; source: "cdn" | "info" } | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLoadTimeRef = useRef(0);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [cadreFilter, setCadreFilter] = useState<CadreFilter>("all");

  // Internal linking support (used by the SAS list page):
  //   /articles/post-sanctioned?oi=<office id> -> shows that exact office from the snapshot
  //   /articles/post-sanctioned?q=<text>       -> simply prefills the search box
  const searchParams = useSearchParams();
  const [oiFilter, setOiFilter] = useState("");
  const appliedParamsRef = useRef("");
  useEffect(() => {
    const oi = (searchParams.get("oi") ?? "").trim();
    const q = (searchParams.get("q") ?? "").trim();
    const paramKey = `${oi}::${q}`;
    if (appliedParamsRef.current === paramKey) return;
    appliedParamsRef.current = paramKey;
    if (oi) {
      setOiFilter(oi);
      setSearchInput(oi);
      setSearchQuery("");
    } else if (q) {
      setOiFilter("");
      setSearchInput(q);
      setSearchQuery(q.toLowerCase());
    }
  }, [searchParams]);

  // JRA drill-down: clicking a JRA count opens a panel listing the JRA staff
  // (from the RSACS cadre list) whose office id matches that row.
  const [jraPanel, setJraPanel] = useState<{ officeId: string; officeName: string } | null>(null);
  const [rsacsHeaders, setRsacsHeaders] = useState<string[]>([]);
  const [rsacsRows, setRsacsRows] = useState<PostSanctionedRow[]>([]);
  const [rsacsLoading, setRsacsLoading] = useState(false);
  const [rsacsError, setRsacsError] = useState<string | null>(null);
  const rsacsFetchStartedRef = useRef(false);

  const openJraPanel = useCallback((officeId: string, officeName: string) => {
    setJraPanel({ officeId, officeName });
    if (rsacsFetchStartedRef.current) return;
    rsacsFetchStartedRef.current = true;
    setRsacsLoading(true);
    void (async () => {
      try {
        const res = await fetch("/rsacs/rsacs-base-snapshot.json", { cache: "force-cache" });
        if (!res.ok) throw new Error("Failed to load RSACS cadre data.");
        const data = await res.json();
        setRsacsHeaders(data.headers ?? []);
        setRsacsRows(data.rows ?? []);
        setRsacsError(null);
      } catch (err) {
        setRsacsError((err as Error)?.message || "Failed to load RSACS cadre data.");
      } finally {
        setRsacsLoading(false);
      }
    })();
  }, []);

  // Close the panel with the Escape key and lock background scroll while open
  useEffect(() => {
    if (!jraPanel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setJraPanel(null);
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [jraPanel]);

  const panelPeople = useMemo(() => {
    if (!jraPanel || rsacsRows.length === 0) return [];
    const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
    const oiHeader = rsacsHeaders.find((h) => norm(h) === "oi") ?? "";
    const postHeader = rsacsHeaders.find((h) => norm(h) === "post") ?? "";
    if (!oiHeader) return [];
    return rsacsRows.filter((row) => {
      if (String(row[oiHeader] ?? "").trim() !== jraPanel.officeId) return false;
      return /\bjra\b|junior accountant/i.test(String(row[postHeader] ?? ""));
    });
  }, [jraPanel, rsacsHeaders, rsacsRows]);

  const panelFieldValue = useCallback(
    (row: PostSanctionedRow, names: string[]) => {
      const normalizedNames = names.map((name) => name.toLowerCase().replace(/[^a-z0-9]/g, ""));
      const header = rsacsHeaders.find((h) => normalizedNames.includes(h.toLowerCase().replace(/[^a-z0-9]/g, "")));
      const value = header ? String(row[header] ?? "").trim() : "";
      return value || "-";
    },
    [rsacsHeaders]
  );

  const showToast = useCallback((message: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToast({ message, source: "info" });
    toastTimeoutRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const showSourceToast = useCallback(() => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }

    setToast({
      message: "⚡ Loaded from static CDN file",
      source: "cdn",
    });

    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  useEffect(() => {
    return () => { if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current); };
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearchQuery(searchInput.trim().toLowerCase());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Load from static JSON (CDN-cached by Vercel)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/postsanctioned/postsanctioned-snapshot.json", {
          cache: "force-cache",
        });
        if (cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        setHeaders(data.headers);
        setDisplayHeaders(data.displayHeaders);
        setAllRows(data.rows);
        setTotalRows(data.rows.length);
        setDisplayCount(Math.min(DISPLAY_INITIAL, data.rows.length));
        setError(null);
        showSourceToast();
      } catch (err) {
        if (!cancelled) setError((err as Error)?.message || "Failed to load data");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [showSourceToast]);

  // Local filtering
  const filteredRows = useMemo(() => {
    // An ?oi= link filters to that exact office_id, taking precedence over text search
    if (oiFilter) {
      return allRows.filter((row) => (row.office_id ?? "").trim() === oiFilter);
    }
    if (!searchQuery) return allRows;
    const tokens = searchQuery.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return allRows;
    return allRows.filter((row) => {
      const searchable = Object.values(row).join(" ").toLowerCase();
      return tokens.every((token) => searchable.includes(token));
    });
  }, [oiFilter, allRows, searchQuery]);

  // Cadre filter
  const cadreFilteredRows = useMemo(() => {
    if (cadreFilter === "all") return filteredRows;
    return filteredRows.filter((row) => getCadreFilterKey(row) === cadreFilter);
  }, [filteredRows, cadreFilter]);

  // Sort
  const sortedRows = useMemo(() => {
    if (!sortColumn) return cadreFilteredRows;
    return [...cadreFilteredRows].sort((a, b) => {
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
  }, [cadreFilteredRows, sortColumn, sortDirection]);

  // Compute filtered counts for AAO-I, AAO-II, JRA based on current search results
  // Sums the actual number of posts (sanctioned values), not just row counts
  const filteredCounts = useMemo(() => {
    const counts = { aao1: 0, aao2: 0, jra: 0 };
    for (const row of filteredRows) {
      counts.aao1 += Number(row.sanctioned_aao1) || 0;
      counts.aao2 += Number(row.sanctioned_aao2) || 0;
      counts.jra += Number(row.sanctioned_jra) || 0;
    }
    return counts;
  }, [filteredRows]);

  // Grand totals shown in the table header, summed across every row of the dataset
  // (counted from the actual data instead of the fixed values stored in the snapshot)
  const grandTotals = useMemo(() => {
    const totals = { sanctionedAao1: 0, sanctionedAao2: 0, sanctionedJra: 0, postedAao1: 0, postedAao2: 0, postedJra: 0 };
    for (const row of allRows) {
      totals.sanctionedAao1 += Number(row.sanctioned_aao1) || 0;
      totals.sanctionedAao2 += Number(row.sanctioned_aao2) || 0;
      totals.sanctionedJra += Number(row.sanctioned_jra) || 0;
      totals.postedAao1 += Number(row.posted_aao1) || 0;
      totals.postedAao2 += Number(row.posted_aao2) || 0;
      totals.postedJra += Number(row.posted_jra) || 0;
    }
    return totals;
  }, [allRows]);

  // Sum of total posts of AAO I + AAO II + JRA for each section
  const sanctionedGrandTotal = grandTotals.sanctionedAao1 + grandTotals.sanctionedAao2 + grandTotals.sanctionedJra;
  const postedGrandTotal = grandTotals.postedAao1 + grandTotals.postedAao2 + grandTotals.postedJra;

  // Column group sizes for the header row, derived from the actual data headers
  // (fall back to the original 3/4/4 layout while data is still loading)
  const officeColumnCount = headers.filter((h) => !h.startsWith("sanctioned_") && !h.startsWith("posted_")).length || 3;
  const sanctionedColumnCount = headers.filter((h) => h.startsWith("sanctioned_")).length || 4;
  const postedColumnCount = headers.filter((h) => h.startsWith("posted_")).length || 3;

  const handleSort = useCallback((header: string) => {
    if (sortColumn === header) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(header);
      setSortDirection("asc");
    }
  }, [sortColumn]);

  const visibleRows = sortedRows.slice(0, displayCount);

  const selectCadre = useCallback((filter: CadreFilter) => {
    setCadreFilter(filter);
    setDisplayCount(DISPLAY_INITIAL);
  }, []);

  const effectiveMatched = sortedRows.length;

  const exportColumns = useMemo(
    () => headers.map((key, index) => ({ key, label: displayHeaders[index] || key })),
    [displayHeaders, headers]
  );

  const pdfHead = useMemo(() => {
    const groupCells: { content: string; colSpan: number }[] = [];
    for (const column of exportColumns) {
      const content = column.key.startsWith("sanctioned_")
        ? "Sanctioned"
        : column.key.startsWith("posted_")
          ? "Posted"
          : "Office Details";
      const previous = groupCells[groupCells.length - 1];
      if (previous?.content === content) {
        previous.colSpan += 1;
      } else {
        groupCells.push({ content, colSpan: 1 });
      }
    }
    return [groupCells, exportColumns.map(({ label }) => label)];
  }, [exportColumns]);

  const downloadRows = useCallback(() => {
    if (isLoading) {
      showToast("Data is still loading");
      return null;
    }
    if (sortedRows.length === 0) {
      showToast("No data to download");
      return null;
    }
    return sortedRows;
  }, [isLoading, showToast, sortedRows]);

  const prepareExportData = useCallback((rows: PostSanctionedRow[]) => {
    const labels = exportColumns.map(({ label }) => label);
    const values = rows.map((row) => exportColumns.map(({ key }) => row[key] ?? ""));
    const totals = exportColumns
      .filter(({ key }) => /^(sanctioned|posted)_/.test(key))
      .map(({ key, label }) => [label, rows.reduce((total, row) => total + (Number(row[key]) || 0), 0)] as [string, number]);
    const longestValues = exportColumns.map(({ label }) => label.length);

    for (const row of values) {
      row.forEach((value, index) => {
        longestValues[index] = Math.max(longestValues[index], String(value).length);
      });
    }

    const pdfColumnStyles = Object.fromEntries(exportColumns.map(({ key }, index) => {
      const maxWidth = key === "office" ? 260 : key === "office_id" ? 60 : 70;
      const minWidth = /^(sanctioned|posted)_/.test(key) ? 48 : 36;
      return [index, { cellWidth: Math.min(maxWidth, Math.max(minWidth, longestValues[index] * 3.5 + 12)) }];
    }));

    return { labels, values, totals, pdfColumnStyles };
  }, [exportColumns]);

  const downloadExcel = useCallback(() => {
    const rowsToDownload = downloadRows();
    if (!rowsToDownload) return;

    const { labels, values, totals } = prepareExportData(rowsToDownload);
    const worksheet = XLSX.utils.aoa_to_sheet([labels, ...values]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Post Sanctioned");
    const summaryWorksheet = XLSX.utils.aoa_to_sheet([
      ["Column", "Total"],
      ...totals,
    ]);
    XLSX.utils.book_append_sheet(workbook, summaryWorksheet, "Totals");
    const workbookOutput = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const blob = new Blob([workbookOutput], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `post-sanctioned-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("Excel file downloaded");
  }, [downloadRows, prepareExportData, showToast]);

  const downloadPdf = useCallback(() => {
    const rowsToDownload = downloadRows();
    if (!rowsToDownload) return;

    try {
      const { values, totals, pdfColumnStyles } = prepareExportData(rowsToDownload);
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      doc.setFontSize(16);
      doc.setTextColor("#ea580c");
      doc.text("Post Sanctioned Cadre List", 40, 40);
      doc.setFontSize(10);
      doc.setTextColor("#000000");
      doc.text(`Total: ${rowsToDownload.length} rows`, 40, 60);
      const totalsText = totals.map(([label, total]) => `${label}: ${total}`);
      doc.text(totalsText, 180, 60);
      autoTable(doc, {
        head: pdfHead,
        body: values.map((row) => row.map((value) => String(value === "" ? "-" : value))),
        startY: 95,
        theme: "grid",
        styles: { fontSize: 7, cellPadding: 3, overflow: "linebreak" },
        headStyles: { fillColor: [255, 247, 237], textColor: [0, 0, 0], overflow: "linebreak", halign: "center", valign: "middle" },
        columnStyles: pdfColumnStyles,
        margin: { left: 40, right: 40 },
      });
      doc.save(`post-sanctioned-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.pdf`);
      showToast("PDF file downloaded");
    } catch {
      showToast("Failed to generate PDF");
    }
  }, [downloadRows, pdfHead, prepareExportData, showToast]);

  const loadMoreRows = useCallback(() => {
    if (isLoading) return;
    const now = Date.now();
    if (now - lastLoadTimeRef.current < LOAD_MORE_THROTTLE_MS) return;
    lastLoadTimeRef.current = now;
    if (displayCount < sortedRows.length) {
      setDisplayCount((current) => Math.min(current + LOAD_MORE_SIZE, sortedRows.length));
    }
  }, [isLoading, displayCount, sortedRows.length]);

  useEffect(() => {
    if (isLoading || !loadMoreRef.current || displayCount >= sortedRows.length) return;
    const sentinel = loadMoreRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) loadMoreRows(); },
      { root: null, rootMargin: "400px 0px", threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [displayCount, isLoading, loadMoreRows, sortedRows.length]);

  useEffect(() => {
    if (isLoading || displayCount >= sortedRows.length) return;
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
  }, [displayCount, isLoading, loadMoreRows, sortedRows.length]);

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

  const resultText = searchQuery || cadreFilter !== "all" ? `${effectiveMatched} results` : `${totalRows} rows`;

  return (
    <article className="w-full max-w-none px-0 py-3">
      <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
        <h1 className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
          Post Sanctioned Cadre List
        </h1>
        <p className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-lg font-semibold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:flex-shrink-0">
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
          <div className="animate-pulse rounded-full border border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/50 dark:text-orange-300 px-2 py-1 text-[11px] font-semibold shadow-sm">
            {toast.message}
          </div>
        ) : (
          <div className="h-6" aria-hidden="true" />
        )}
        <div className="flex-1" />
        <div className="flex flex-row flex-nowrap gap-1 overflow-x-auto justify-end">
          <button type="button" onClick={downloadExcel} className="inline-flex items-center justify-center rounded-md border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 transition hover:bg-emerald-200 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200 dark:hover:bg-emerald-900/70 sm:px-3 sm:py-1 sm:text-xs lg:px-4 lg:py-1.5 lg:text-sm" aria-label="Download Excel" title="Download Excel">
            <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5 lg:h-4 lg:w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5l2 2h5a2 2 0 012 2v11a2 2 0 01-2 2z" /></svg>
            <span className="ml-0.5">Excel</span>
          </button>
          <button type="button" onClick={downloadPdf} className="inline-flex items-center justify-center rounded-md border border-indigo-300 bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800 transition hover:bg-indigo-200 dark:border-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200 dark:hover:bg-indigo-900/70 sm:px-3 sm:py-1 sm:text-xs lg:px-4 lg:py-1.5 lg:text-sm" aria-label="Download PDF" title="Download PDF">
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
          onChange={(e) => {
            // Typing manually cancels the exact-office filter from an ?oi= link
            setOiFilter("");
            setSearchInput(e.target.value);
          }}
          className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-500 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-900/70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400 sm:px-4 sm:py-2.5 sm:text-base"
        />
        <div className="grid grid-cols-3 gap-1.5 text-center text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-4 sm:gap-2">
          <button type="button" onClick={() => selectCadre("all")} aria-pressed={cadreFilter === "all"}
            className={`col-span-3 rounded-lg border px-2 py-1 text-center text-[11px] transition sm:col-span-1 sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "all" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}>
            Rows: <span className="font-semibold">{resultText}</span>
          </button>
          <button type="button" onClick={() => selectCadre("aao1")} aria-pressed={cadreFilter === "aao1"}
            className={`rounded-lg border px-2 py-1 text-[11px] text-center transition sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "aao1" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}>
            AAO-I: <span className="font-semibold">{filteredCounts.aao1}</span>
          </button>
          <button type="button" onClick={() => selectCadre("aao2")} aria-pressed={cadreFilter === "aao2"}
            className={`rounded-lg border px-2 py-1 text-[11px] text-center transition sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "aao2" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}>
            AAO-II: <span className="font-semibold">{filteredCounts.aao2}</span>
          </button>
          <button type="button" onClick={() => selectCadre("jra")} aria-pressed={cadreFilter === "jra"}
            className={`rounded-lg border px-2 py-1 text-[11px] text-center transition sm:px-3 sm:py-1.5 sm:text-xs ${cadreFilter === "jra" ? "border-orange-400 bg-orange-200 font-semibold text-orange-900 dark:border-orange-500 dark:bg-orange-900/70 dark:text-orange-100" : "border-orange-200 bg-orange-50 text-slate-600 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-slate-300 dark:hover:bg-orange-900/60"}`}>
            JRA: <span className="font-semibold">{filteredCounts.jra}</span>
          </button>
        </div>
      </div>

      <section className="not-prose mx-1 rounded-lg border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 px-1 py-3 shadow-lg shadow-orange-100 dark:border-orange-900/70 dark:from-orange-950 dark:via-slate-950 dark:to-amber-950 dark:shadow-black/30">
        <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
          <table className="w-full border-collapse text-[11px] sm:text-sm" style={{ tableLayout: "auto" }}>
            <thead className="sticky top-0 z-10">
              <tr className="bg-orange-100/90 backdrop-blur dark:bg-orange-950/80 border-b border-orange-200 dark:border-orange-900/70">
                <th colSpan={officeColumnCount} className="border-r border-orange-200 px-1.5 py-1 text-center text-xs font-bold text-slate-700 dark:border-orange-900/70 dark:text-slate-200 sm:px-3 sm:py-1.5">Office Details</th>
                <th colSpan={sanctionedColumnCount} className="border-r border-orange-200 px-1.5 py-1 text-center text-xs font-bold text-orange-700 dark:border-orange-900/70 dark:text-orange-300">Sanctioned{allRows.length > 0 && ` (${sanctionedGrandTotal.toLocaleString("en-IN")})`}</th>
                <th colSpan={postedColumnCount} className="px-1.5 py-1 text-center text-xs font-bold text-amber-700 dark:text-amber-300">Posted{allRows.length > 0 && ` (${postedGrandTotal.toLocaleString("en-IN")})`}</th>
              </tr>
              <tr className="bg-orange-50/90 backdrop-blur dark:bg-orange-950/60 border-b border-orange-200 dark:border-orange-900/70">
                {headers.map((header, idx) => {
                  const isSorted = sortColumn === header;
                  const si = isSorted ? (sortDirection === "asc" ? " ▲" : " ▼") : "";
                  const headerLabel = displayHeaders[idx] || header;
                  // Short headings like "AAO I" / "AAO II" / "Jr Acct" stay on one line
                  // (matching AAOI / AAOII / JRA on the Posted side); long labels still wrap.
                  const keepOneLine = headerLabel.length <= 8;
                  return (
                    <th key={header}
                      className="border-r border-orange-200 px-1.5 py-1.5 text-center font-semibold overflow-hidden whitespace-normal break-words text-slate-900 last:border-r-0 dark:border-orange-900/70 dark:text-slate-100 sm:px-3 sm:py-2"
                      style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}>
                      <button type="button" onClick={() => handleSort(header)}
                        className="inline-flex w-full items-center justify-center gap-1 text-center font-semibold text-slate-900 transition-colors hover:text-orange-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-100 dark:hover:text-orange-300">
                        <span className={keepOneLine ? "whitespace-nowrap" : "break-words"}>{headerLabel}</span>
                        <span aria-hidden="true" className={isSorted ? "text-orange-600 dark:text-orange-300" : "text-slate-400 dark:text-slate-500"}>{isSorted ? si : " ↕"}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {error ? (
                <tr><td colSpan={headers.length || 11} className="p-4 text-center text-red-600 dark:text-red-400">{error}</td></tr>
              ) : isLoading ? (
                <tr><td colSpan={headers.length || 11} className="p-8 text-center text-slate-500 dark:text-slate-400">
                  <div className="flex items-center justify-center gap-2">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" /> Loading...
                  </div>
                </td></tr>
              ) : headers.length === 0 ? (
                <tr><td colSpan={11} className="p-4 text-center text-slate-500 dark:text-slate-400">No data found.</td></tr>
              ) : visibleRows.length === 0 ? (
                <tr><td colSpan={headers.length} className="p-4 text-center text-slate-500 dark:text-slate-400">No results found.</td></tr>
              ) : (
                visibleRows.map((row, rowIndex) => (
                  <tr key={`${rowIndex}-${row.sno ?? rowIndex}`} className="border-b border-orange-100 transition-colors duration-150 last:border-b-0 hover:bg-orange-50/60 dark:border-orange-900/60 dark:hover:bg-orange-950/30">
                    {headers.map((header) => {
                      const raw = row[header];
                      const displayValue = raw !== undefined && raw !== null && raw !== "" ? raw : "-";
                      const isNumeric = header.startsWith("sanctioned_") || header.startsWith("posted_");
                      const isJraCountButton =
                        header === "posted_jra" &&
                        Number(raw) > 0 &&
                        Boolean(String(row.office_id ?? "").trim());
                      return (
                        <td
                          key={`${rowIndex}-${header}`}
                          className={`border-r border-orange-100 px-1.5 py-1 align-top overflow-hidden text-slate-900 last:border-r-0 dark:border-orange-900/60 dark:text-slate-100 sm:px-3 sm:py-1.5 ${isNumeric ? "text-center" : ""}`}
                        >
                          {header === "office" ? (
                            <span className="text-xs leading-tight">{displayValue}</span>
                          ) : isJraCountButton ? (
                            <button
                              type="button"
                              onClick={() => openJraPanel(String(row.office_id ?? "").trim(), String(row.office ?? ""))}
                              title="Show JRAs posted at this office"
                              className="w-full cursor-pointer font-semibold text-orange-700 underline decoration-dotted underline-offset-2 transition-colors hover:text-orange-600 hover:decoration-solid dark:text-orange-300 dark:hover:text-orange-200"
                            >
                              {displayValue}
                            </button>
                          ) : (
                            <span className="whitespace-nowrap">{displayValue}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 animate-in fade-in-0 duration-300">
          <p>Showing {displayCount} / {effectiveMatched} rows</p>
          <div ref={loadMoreRef} className="h-4" aria-hidden="true" />
          {displayCount < sortedRows.length && (
            <p className="animate-pulse">Loading more rows...</p>
          )}
        </div>
      </section>

      {jraPanel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-sm sm:p-4"
          onClick={() => setJraPanel(null)}
          role="dialog"
          aria-modal="true"
          aria-label="JRAs posted at this office"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-orange-200 bg-white shadow-2xl dark:border-orange-900/70 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-orange-200 px-3 py-2.5 dark:border-orange-900/70 sm:px-4">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-orange-700 dark:text-orange-300 sm:text-base">
                  JRAs posted at this office
                  <span className="ml-2 rounded-full border border-orange-200 bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/70 dark:text-orange-200">
                    {rsacsLoading ? "…" : panelPeople.length}
                  </span>
                </h3>
                <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400" title={jraPanel.officeName}>
                  {jraPanel.officeName} <span className="font-semibold">· OI {jraPanel.officeId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJraPanel(null)}
                aria-label="Close"
                className="rounded-md border border-orange-200 bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-700 transition hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/70 dark:text-orange-200 dark:hover:bg-orange-900/70"
              >
                ✕
              </button>
            </div>

            <div className="min-h-32 flex-1 overflow-auto">
              {rsacsLoading ? (
                <div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500 dark:text-slate-400">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />
                  Loading RSACS cadre data…
                </div>
              ) : rsacsError ? (
                <p className="p-6 text-center text-sm text-red-600 dark:text-red-400">{rsacsError}</p>
              ) : panelPeople.length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-600 dark:text-slate-400">
                  No JRA records found for this office in the RSACS cadre list.
                </p>
              ) : (
                <table className="w-full border-collapse text-[11px] sm:text-sm">
                  <thead className="sticky top-0 z-10 bg-orange-100/95 backdrop-blur dark:bg-orange-950/90">
                    <tr className="border-b border-orange-200 dark:border-orange-900/70">
                      {["S.No.", "Name", "Link No", "DOB", "Present Posting", "Joining", "Mobile"].map((label) => (
                        <th
                          key={label}
                          className="border-r border-orange-200 px-1.5 py-1.5 text-center font-semibold text-slate-900 last:border-r-0 dark:border-orange-900/70 dark:text-slate-100 sm:px-3"
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {panelPeople.map((row, index) => (
                      <tr
                        key={index}
                        className="border-b border-orange-100 last:border-b-0 hover:bg-orange-50/60 dark:border-orange-900/60 dark:hover:bg-orange-950/30"
                      >
                        {[
                          ["sno", "serialno"],
                          ["name"],
                          ["linkno", "linknumber", "link"],
                          ["dob", "dateofbirth"],
                          ["presentposting"],
                          ["joiningatpresentposting"],
                          ["mobile"],
                        ].map((names, cellIdx) => (
                          <td
                            key={cellIdx}
                            className="border-r border-orange-100 px-1.5 py-1 align-top last:border-r-0 dark:border-orange-900/60 sm:px-3 sm:py-1.5"
                          >
                            {panelFieldValue(row, names)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="border-t border-orange-200 px-3 py-1.5 text-[11px] text-slate-500 dark:border-orange-900/70 dark:text-slate-400 sm:px-4">
              Source: RSACS cadre list (files/rsacs) · matched by office ID
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
