import { readWorkbookFromPublic } from "@/lib/excel";
import SearchableTable from "./SearchableTable";

export const revalidate = 3600; // Cache for 1 hour in production, re-validate on-demand in dev

const EXCEL_RELATIVE_PATH = "files/rsacs/02202026121643PMSASListJRA.xlsx";

export default async function SaSJRAListPage() {
  const sheets = await readWorkbookFromPublic(EXCEL_RELATIVE_PATH);

  // Ensure data is JSON serializable
  const cleanSheets = sheets.map((sheet) => ({
    name: String(sheet.name),
    headers: sheet.headers.map((h) => String(h)),
    rows: sheet.rows.map((row) =>
      Object.fromEntries(
        sheet.headers.map((header) => [
          String(header),
          row[header] !== null && row[header] !== undefined ? String(row[header]) : "",
        ])
      )
    ),
  }));

  return (
    <article className="max-w-none">
      <h1 className="text-3xl font-bold mb-2">List of Subordinate Accounts Services Officials (Jr.Accountants) </h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-8 break-all">
        Source file: {EXCEL_RELATIVE_PATH}
      </p>

      {cleanSheets.length === 0 ? (
        <p className="text-gray-600 dark:text-gray-400">No sheets found in the Excel file.</p>
      ) : (
        <div className="space-y-10">
          {cleanSheets.map((sheet) => (
            <SearchableTable key={sheet.name} sheet={sheet} />
          ))}
        </div>
      )}
    </article>
  );
}