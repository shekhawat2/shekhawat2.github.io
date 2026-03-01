"use client";

import { useState, useMemo, useCallback, useEffect } from "react";

type ExcelSheetData = {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
};

export default function SearchableTable({ sheet }: { sheet: ExcelSheetData }) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  // Debounce search input for smooth performance
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, 150); // 150ms debounce

    return () => clearTimeout(timer);
  }, [searchInput]);

  const filteredRows = useMemo(() => {
    if (!debouncedQuery.trim()) {
      return sheet.rows;
    }

    const query = debouncedQuery.toLowerCase();
    return sheet.rows.filter((row) =>
      sheet.headers.some((header) => {
        const cellValue = (row[header] || "").toLowerCase();
        return cellValue.includes(query);
      })
    );
  }, [debouncedQuery, sheet.rows, sheet.headers]);

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearchInput(e.target.value);
    },
    []
  );

  const resultText = debouncedQuery.trim()
    ? `${filteredRows.length} / ${sheet.rows.length} results`
    : `${sheet.rows.length} rows`;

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
        <p className="text-gray-600 dark:text-gray-400">No tabular data found in this sheet.</p>
      ) : filteredRows.length === 0 ? (
        <p className="text-gray-600 dark:text-gray-400">No results found for &quot;{debouncedQuery}&quot;</p>
      ) : (
        <div className="overflow-x-auto border border-gray-300 dark:border-gray-600 rounded-lg">
          <table className="border-collapse w-full text-xs sm:text-sm">
            <thead className="bg-gray-100 dark:bg-gray-800 sticky top-0">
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
              {filteredRows.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="border-b last:border-b-0 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
                >
                  {sheet.headers.map((header) => (
                    <td
                      key={`${rowIndex}-${header}`}
                      className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-2 sm:px-3 py-1.5 text-black dark:text-white align-top"
                    >
                      {row[header] || "-"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
