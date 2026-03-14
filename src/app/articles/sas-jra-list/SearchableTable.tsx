"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";

type ExcelSheetData = {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
};

export default function SearchableTable({ sheet }: { sheet: ExcelSheetData }) {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [tableVisible, setTableVisible] = useState(false);
  const [displayCount, setDisplayCount] = useState(50);
  const tableRef = useRef<HTMLDivElement>(null);
  const loadMoreIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const startGradualLoading = useCallback(() => {
    if (loadMoreIntervalRef.current) return;

    loadMoreIntervalRef.current = setInterval(() => {
      setDisplayCount((prev) => {
        const newCount = prev + 150;
        if (newCount >= sheet.rows.length) {
          if (loadMoreIntervalRef.current) {
            clearInterval(loadMoreIntervalRef.current);
            loadMoreIntervalRef.current = null;
          }
          return sheet.rows.length;
        }
        return newCount;
      });
    }, 300);
  }, [sheet.rows.length]);

  // Intersection Observer for lazy loading table and gradual row loading
  useEffect(() => {
    let observer: IntersectionObserver | null = null;

    const timer = setTimeout(() => {
      if (!tableRef.current) {
        setTableVisible(true);
        startGradualLoading();
        return;
      }

      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setTableVisible(true);
            startGradualLoading();
            if (observer) observer.disconnect();
          }
        },
        { rootMargin: "100px" }
      );

      observer.observe(tableRef.current);
    }, 50);

    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
      if (loadMoreIntervalRef.current) clearInterval(loadMoreIntervalRef.current);
    };
  }, [startGradualLoading]);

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
  const filteredRows = useMemo(() => {
    if (!searchQuery) {
      return searchableRows;
    }

    // Split query into keywords and filter rows that match ALL keywords (AND logic)
    const keywords = searchQuery.split(/\s+/).filter((k) => k.length > 0);
    return searchableRows.filter((row) =>
      keywords.every((keyword) => row.searchable.includes(keyword))
    );
  }, [searchQuery, searchableRows]);

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearchInput(e.target.value);
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim().toLowerCase());
      setDisplayCount(50); // Reset to 50 when searching
      // Clear any ongoing loading and restart it
      if (loadMoreIntervalRef.current) {
        clearInterval(loadMoreIntervalRef.current);
        loadMoreIntervalRef.current = null;
      }
      startGradualLoading();
    }, 140);

    return () => clearTimeout(timer);
  }, [searchInput, startGradualLoading]);

  const resultText = searchQuery
    ? `${filteredRows.length} / ${sheet.rows.length} results`
    : `${sheet.rows.length} rows`;

  // Calculate optimal column widths based on header lengths and content
  const columnWidths = useMemo(() => {
    return sheet.headers.map((header) => {
      const headerLower = header.toLowerCase().replace(/[.\s]/g, '');
      // Fixed minimal widths for specific columns
      if (headerLower === 'sno') {
        return { percentage: 1, minWidth: 1 };
      }
      if (header.toLowerCase().includes('name')) {
        return { percentage: 20, minWidth: 100 };
      }
      if (headerLower.includes('linkno')) {
        return { percentage: 1, minWidth: 5 };
      }
      if (headerLower.includes('dob')) {
        return { percentage: 1, minWidth: 5 };
      }
      if (headerLower.includes('dateofpresentposting')) {
        return { percentage: 1, minWidth: 1 };
      }
      if (headerLower.includes('presentpost')) {
        return { percentage: 40, minWidth: 200 };
      }
      if (headerLower.includes('mobileno')) {
        return { percentage: 1, minWidth: 5 };
      }
      // Default for other columns
      return { percentage: 1, minWidth: 20 };
    });
  }, [sheet.headers]);

  // Only create JSX for visible rows to improve performance
  const visibleRows = useMemo(() => filteredRows.slice(0, displayCount), [filteredRows, displayCount]);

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

  return (
    <section className="not-prose rounded-xl border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 p-3 shadow-lg shadow-orange-100 dark:border-orange-900/70 dark:from-orange-950 dark:via-slate-950 dark:to-amber-950 dark:shadow-black/30 sm:rounded-2xl sm:p-6 max-[900px]:landscape:rounded-lg max-[900px]:landscape:mx-1 max-[900px]:landscape:px-1 max-[900px]:landscape:py-3">
      <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4 sm:gap-3">
        <h2 className="text-base font-bold text-orange-700 dark:text-orange-300 sm:text-xl">{sheet.name}</h2>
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
          className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-500 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-900/70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400 sm:px-4 sm:py-2.5 sm:text-base"
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {resultText}
        </p>
      </div>

      {sheet.rows.length === 0 || sheet.headers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No tabular data found in this sheet.
        </p>
      ) : filteredRows.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No results found for &quot;{searchInput}&quot;
        </p>
      ) : tableVisible ? (
        <>
          <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90" ref={tableRef}>
            <table className="w-full border-collapse text-[11px] sm:text-sm" style={{ tableLayout: 'auto' }}>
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
            <p className="mt-3 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-orange-500"></span>
              Loading more rows... ({displayCount} / {filteredRows.length})
            </p>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-orange-200 bg-white p-4 dark:border-orange-900/70 dark:bg-slate-900/80" ref={tableRef}>
          <p className="text-slate-600 dark:text-slate-400">Table loading...</p>
        </div>
      )}
    </section>
  );
}
