"use client";

import { useState, useMemo, useCallback, useEffect, useRef, useDeferredValue } from "react";

type ExcelSheetData = {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
};

const INITIAL_DISPLAY_COUNT = 60;
const LOAD_MORE_STEP = 60;
const AUTO_LOAD_DELAY_MS = 80;
const MIN_LOAD_INTERVAL_MS = 180;
const RENDER_BATCH_SIZE = 24;
const RENDER_BATCH_DELAY_MS = 24;

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizePostValue(value: string) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export default function SearchableTable({ sheet }: { sheet: ExcelSheetData }) {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [displayCount, setDisplayCount] = useState(INITIAL_DISPLAY_COUNT);
  const [renderedCount, setRenderedCount] = useState(INITIAL_DISPLAY_COUNT);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const autoLoadLockedRef = useRef(false);
  const lastAutoLoadAtRef = useRef(0);

  // Pre-compute searchable content for each row once
  const searchableRows = useMemo(
    () =>
      sheet.rows.map((row, idx) => ({
        original: row,
        searchable: sheet.headers
          .map((h) => (row[h] || "").toLowerCase())
          .join(" "),
        index: idx,
      })),
    [sheet.rows, sheet.headers]
  );

  // Optimized filtering with pre-computed searchable strings
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredRows = useMemo(() => {
    if (!deferredSearchQuery) {
      return searchableRows;
    }

    // Split query into keywords and filter rows that match ALL keywords (AND logic)
    const keywords = deferredSearchQuery.split(/\s+/).filter((k) => k.length > 0);
    return searchableRows.filter((row) =>
      keywords.every((keyword) => row.searchable.includes(keyword))
    );
  }, [deferredSearchQuery, searchableRows]);

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearchInput(e.target.value);
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim().toLowerCase());
      setDisplayCount(INITIAL_DISPLAY_COUNT);
      setRenderedCount(INITIAL_DISPLAY_COUNT);
    }, 140);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const postHeader = useMemo(
    () => sheet.headers.find((header) => normalizeHeader(header) === "post") ?? null,
    [sheet.headers]
  );

  const cadreCounts = useMemo(() => {
    const counts = {
      aao1: 0,
      aao2: 0,
      jra: 0,
    };

    if (!postHeader) return counts;

    for (const row of filteredRows) {
      const postValue = normalizePostValue(row.original[postHeader] || "");

      if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(postValue)) {
        counts.aao1 += 1;
        continue;
      }

      if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(postValue)) {
        counts.aao2 += 1;
        continue;
      }

      if (/\bjra\b|junior accountant/.test(postValue)) {
        counts.jra += 1;
      }
    }

    return counts;
  }, [filteredRows, postHeader]);

  const handleLoadMore = useCallback(() => {
    if (autoLoadLockedRef.current) return;

    const now = Date.now();
    if (now - lastAutoLoadAtRef.current < MIN_LOAD_INTERVAL_MS) return;

    autoLoadLockedRef.current = true;
    lastAutoLoadAtRef.current = now;

    window.setTimeout(() => {
      setDisplayCount((prev) => Math.min(prev + LOAD_MORE_STEP, filteredRows.length));

      window.requestAnimationFrame(() => {
        autoLoadLockedRef.current = false;
      });
    }, AUTO_LOAD_DELAY_MS);
  }, [filteredRows.length]);

  const resultText = searchQuery
    ? `${filteredRows.length} / ${sheet.rows.length} results`
    : `${sheet.rows.length} rows`;

  // Calculate optimal column widths based on header lengths and content
  const columnWidths = useMemo(() => {
    const widthByHeader: Record<string, { percentage: number; minWidth: number }> = {
      sno: { percentage: 1, minWidth: 1 },
      name: { percentage: 12, minWidth: 60 },
      post: { percentage: 1, minWidth: 65 },
      linkno: { percentage: 1, minWidth: 1 },
      dob: { percentage: 1, minWidth: 1 },
      presentposting: { percentage: 20, minWidth: 150 },
      joiningatpresentposting: { percentage: 1, minWidth: 1 },
      mobile: { percentage: 1, minWidth: 1 },
    };

    return sheet.headers.map((header) => {
      const normalizedHeader = normalizeHeader(header);
      const explicitWidth = widthByHeader[normalizedHeader];
      if (explicitWidth) return explicitWidth;

      // Default for other columns
      return { percentage: 1, minWidth: 20 };
    });
  }, [sheet.headers]);

  const targetRenderedCount = Math.min(displayCount, filteredRows.length);

  useEffect(() => {
    setRenderedCount(Math.min(INITIAL_DISPLAY_COUNT, filteredRows.length));
  }, [deferredSearchQuery, filteredRows.length]);

  useEffect(() => {
    if (renderedCount >= targetRenderedCount) {
      return;
    }

    let cancelled = false;
    let timer: number | null = null;

    const step = () => {
      if (cancelled) return;

      let shouldContinue = false;
      setRenderedCount((current) => {
        const next = Math.min(current + RENDER_BATCH_SIZE, targetRenderedCount);
        shouldContinue = next < targetRenderedCount;
        return next;
      });

      if (!cancelled && shouldContinue) {
        timer = window.setTimeout(step, RENDER_BATCH_DELAY_MS);
      }
    };

    timer = window.setTimeout(step, RENDER_BATCH_DELAY_MS);

    return () => {
      cancelled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, [renderedCount, targetRenderedCount]);

  // Only create JSX for visible rows to improve performance
  const visibleRows = useMemo(() => filteredRows.slice(0, renderedCount), [filteredRows, renderedCount]);

  const renderedRows = useMemo(
    () =>
      visibleRows.map((row) => (
        <tr
          key={row.index}
          className="border-b border-orange-100 transition-colors last:border-b-0 hover:bg-orange-50/60 dark:border-orange-900/60 dark:hover:bg-orange-950/30"
        >
          {sheet.headers.map((header, idx) => (
            <td
              key={`${row.index}-${header}`}
              className="border-r border-orange-100 px-1.5 py-1 align-top break-words overflow-hidden text-slate-900 last:border-r-0 dark:border-orange-900/60 dark:text-slate-100 sm:px-3 sm:py-1.5"
              style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
            >
              {row.original[header] || "-"}
            </td>
          ))}
        </tr>
      )),
    [visibleRows, sheet.headers, columnWidths]
  );

  const hasMore = displayCount < filteredRows.length;

  useEffect(() => {
    if (!hasMore || !loadMoreRef.current) {
      autoLoadLockedRef.current = false;
      return;
    }

    const sentinel = loadMoreRef.current;
    let isObserving = true;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!isObserving || !entry.isIntersecting) return;
        handleLoadMore();
      },
      {
        root: null,
        rootMargin: "400px 0px",
        threshold: 0.01,
      }
    );

    observer.observe(sentinel);

    return () => {
      isObserving = false;
      observer.disconnect();
    };
  }, [hasMore, handleLoadMore]);

  return (
    <section className="not-prose rounded-lg border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 p-3 px-1 py-3 shadow-lg shadow-orange-100 dark:border-orange-900/70 dark:from-orange-950 dark:via-slate-950 dark:to-amber-950 dark:shadow-black/30 mx-1">
      <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4 sm:gap-3">
        <h2 className="text-base font-bold text-orange-700 dark:text-orange-300 sm:text-xl max-[1024px]:landscape:text-base">{sheet.name}</h2>
        <span className="rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/70 dark:text-orange-200">
          {sheet.rows.length} rows
        </span>
      </div>

      <div className="mb-4 flex flex-col gap-2">
        <input
          type="text"
          placeholder="Search by name, link no, post, mobile..."
          value={searchInput}
          onChange={handleSearchChange}
          className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-500 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-900/70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400 sm:px-4 sm:py-2.5 sm:text-base max-[1024px]:landscape:text-sm"
        />
        <div className="grid grid-cols-3 gap-1.5 text-center text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-4 sm:gap-2">
          <p className="col-span-3 rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-center sm:col-span-1 sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            Rows: <span className="font-semibold">{resultText}</span>
          </p>
          <p className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-center sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            AAO-I: <span className="font-semibold">{cadreCounts.aao1}</span>
          </p>
          <p className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-center sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            AAO-II: <span className="font-semibold">{cadreCounts.aao2}</span>
          </p>
          <p className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-center sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            JRA: <span className="font-semibold">{cadreCounts.jra}</span>
          </p>
        </div>
      </div>

      {sheet.rows.length === 0 || sheet.headers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No tabular data found in this sheet.
        </p>
      ) : filteredRows.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No results found for &quot;{searchInput}&quot;
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
            <table className="w-full border-collapse text-[11px] sm:text-sm max-[1024px]:landscape:text-[11px]" style={{ tableLayout: 'auto' }}>
              <thead className="sticky top-0 z-10 bg-orange-100/90 backdrop-blur dark:bg-orange-950/80">
                <tr className="border-b border-orange-200 dark:border-orange-900/70">
                  {sheet.headers.map((header, idx) => (
                    <th
                      key={header}
                      className="border-r border-orange-200 px-1.5 py-1.5 text-center font-semibold whitespace-normal break-words overflow-hidden text-slate-900 last:border-r-0 dark:border-orange-900/70 dark:text-slate-100 sm:px-3 sm:py-2"
                      style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {renderedRows}
              </tbody>
            </table>
          </div>
          {hasMore && (
            <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              <p>
                Showing {renderedCount} / {filteredRows.length} rows
              </p>
              <div ref={loadMoreRef} className="h-4" aria-hidden="true" />
              {renderedCount < targetRenderedCount && <p>Loading more rows...</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
