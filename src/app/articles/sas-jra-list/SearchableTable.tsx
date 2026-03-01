"use client";

import { useState, useMemo, useCallback, useEffect } from "react";

type ExcelSheetData = {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
};

export default function SearchableTable({ sheet }: { sheet: ExcelSheetData }) {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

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

    return searchableRows.filter((row) => row.searchable.includes(searchQuery));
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
    }, 140);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const resultText = searchQuery
    ? `${filteredRows.length} / ${sheet.rows.length} results`
    : `${sheet.rows.length} rows`;

  const renderedRows = useMemo(
    () =>
      filteredRows.map((row) => (
        <tr
          key={row.index}
          className="border-b last:border-b-0 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
        >
          {sheet.headers.map((header) => (
            <td
              key={`${row.index}-${header}`}
              className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-2 sm:px-3 py-1.5 text-black dark:text-white align-top"
            >
              {row.original[header] || "-"}
            </td>
          ))}
        </tr>
      )),
    [filteredRows, sheet.headers]
  );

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
      ) : (
        <div className="overflow-x-auto border border-gray-300 dark:border-gray-600 rounded-lg">
          <table className="border-collapse w-full text-xs sm:text-sm">
            <thead className="bg-gray-100 dark:bg-gray-800 sticky top-0 z-10">
              <tr className="border-b border-gray-300 dark:border-gray-600">
                {sheet.headers.map((header) => (
                  <th
                    key={header}
                    className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-2 sm:px-3 py-2 text-left font-semibold text-black dark:text-white whitespace-nowrap"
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
      )}
    </section>
  );
}
