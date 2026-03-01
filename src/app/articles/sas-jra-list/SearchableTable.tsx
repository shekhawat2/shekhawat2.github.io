"use client";

import { useState, useMemo } from "react";

type ExcelSheetData = {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
};

export default function SearchableTable({ sheet }: { sheet: ExcelSheetData }) {
  const [searchQuery, setSearchQuery] = useState("");

  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) {
      return sheet.rows;
    }

    const query = searchQuery.toLowerCase();
    return sheet.rows.filter((row) =>
      sheet.headers.some((header) => {
        const cellValue = (row[header] || "").toLowerCase();
        return cellValue.includes(query);
      })
    );
  }, [searchQuery, sheet.rows, sheet.headers]);

  return (
    <section className="not-prose">
      <div className="mb-4">
        <input
          type="text"
          placeholder="Search..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {sheet.rows.length === 0 || sheet.headers.length === 0 ? (
        <p className="text-gray-600 dark:text-gray-400">No tabular data found in this sheet.</p>
      ) : filteredRows.length === 0 ? (
        <p className="text-gray-600 dark:text-gray-400">No results found for &quot;{searchQuery}&quot;</p>
      ) : (
        <div className="overflow-x-auto border border-gray-300 dark:border-gray-600 rounded-lg">
          <table className="border-collapse w-full text-sm">
            <thead className="bg-gray-100 dark:bg-gray-800">
              <tr className="border-b border-gray-300 dark:border-gray-600">
                {sheet.headers.map((header) => (
                  <th
                    key={header}
                    className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-3 py-2 text-left font-semibold text-black dark:text-white whitespace-nowrap"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b last:border-b-0 border-gray-300 dark:border-gray-600">
                  {sheet.headers.map((header) => (
                    <td
                      key={`${rowIndex}-${header}`}
                      className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-3 py-2 text-black dark:text-white align-top"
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
