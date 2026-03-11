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
        return { percentage: 1, minWidth: 0 };
      }
      if (headerLower.includes('presentpost')) {
        return { percentage: 40, minWidth: 200 };
      }
      if (headerLower.includes('mobileno')) {
        return { percentage: 1, minWidth: 5 };
      }
      // Default for other columns
      return { percentage: 0, minWidth: 20 };
    });
  }, [sheet.headers]);

  // Only create JSX for visible rows to improve performance
  const visibleRows = useMemo(() => filteredRows.slice(0, displayCount), [filteredRows, displayCount]);

  const renderedRows = useMemo(
    () =>
      visibleRows.map((row) => (
        <tr
          key={row.index}
          className="border-b last:border-b-0 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
        >
          {sheet.headers.map((header, idx) => (
            <td
              key={`${row.index}-${header}`}
              className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-2 sm:px-3 py-1.5 text-black dark:text-white align-top break-words overflow-hidden"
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
    <section className="not-prose">
      <div className="mb-4 flex flex-col gap-2">
        <input
          type="text"
          placeholder="Search..."
          value={searchInput}
          onChange={handleSearchChange}
          className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-black dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {resultText}
        </p>
      </div>

      {sheet.rows.length === 0 || sheet.headers.length === 0 ? (
        <p className="text-gray-600 dark:text-gray-400">
          No tabular data found in this sheet.
        </p>
      ) : filteredRows.length === 0 ? (
        <p className="text-gray-600 dark:text-gray-400">
          No results found for &quot;{searchInput}&quot;
        </p>
      ) : tableVisible ? (
        <>
          <div className="overflow-x-auto border border-gray-300 dark:border-gray-600 rounded-lg" ref={tableRef}>
            <table className="border-collapse w-full text-xs sm:text-sm" style={{ tableLayout: 'auto' }}>
              <thead className="bg-gray-100 dark:bg-gray-800 sticky top-0 z-10">
                <tr className="border-b border-gray-300 dark:border-gray-600">
                  {sheet.headers.map((header, idx) => (
                    <th
                      key={header}
                      className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-2 sm:px-3 py-2 text-center font-semibold text-black dark:text-white whitespace-normal break-words overflow-hidden"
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
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
              <span className="inline-block w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
              Loading more rows... ({displayCount} / {filteredRows.length})
            </p>
          )}
        </>
      ) : (
        <div className="border border-gray-300 dark:border-gray-600 rounded-lg p-4 bg-gray-50 dark:bg-gray-900" ref={tableRef}>
          <p className="text-gray-600 dark:text-gray-400">Table loading...</p>
        </div>
      )}
    </section>
  );
}
