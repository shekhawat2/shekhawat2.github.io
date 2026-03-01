import { readWorkbookFromPublic } from "@/lib/excel";

const EXCEL_RELATIVE_PATH = "files/rsacs/02202026121643PMSASListJRA.xlsx";

function formatCellValue(value: string | number | boolean | null): string {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  return String(value);
}

export default async function SaSJRAListPage() {
  const sheets = await readWorkbookFromPublic(EXCEL_RELATIVE_PATH);

  return (
    <article className="max-w-none">
      <h1 className="text-3xl font-bold mb-2">List of Subordinate Accounts Services Officials (Jr.Accountants) </h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-8 break-all">
        Source file: {EXCEL_RELATIVE_PATH}
      </p>

      {sheets.length === 0 ? (
        <p className="text-gray-600 dark:text-gray-400">No sheets found in the Excel file.</p>
      ) : (
        <div className="space-y-10">
          {sheets.map((sheet) => (
            <section key={sheet.name} className="not-prose">
              <h2 className="text-2xl font-semibold mb-4 text-black dark:text-white">{sheet.name}</h2>

              {sheet.rows.length === 0 || sheet.headers.length === 0 ? (
                <p className="text-gray-600 dark:text-gray-400">No tabular data found in this sheet.</p>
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
                      {sheet.rows.map((row, rowIndex) => (
                        <tr key={`${sheet.name}-row-${rowIndex}`} className="border-b last:border-b-0 border-gray-300 dark:border-gray-600">
                          {sheet.headers.map((header) => (
                            <td
                              key={`${sheet.name}-${rowIndex}-${header}`}
                              className="border-r last:border-r-0 border-gray-300 dark:border-gray-600 px-3 py-2 text-black dark:text-white align-top"
                            >
                              {formatCellValue(row[header] ?? null)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </article>
  );
}