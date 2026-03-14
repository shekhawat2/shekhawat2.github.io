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
    <article className="-mx-4 w-[calc(100%+2rem)] max-w-none px-0 py-3 sm:mx-auto sm:w-full sm:p-8 max-[900px]:landscape:-mx-[4.75rem] max-[900px]:landscape:w-[calc(100%+9.5rem)] max-[900px]:landscape:px-0 max-[900px]:landscape:py-3">
      <h1 className="mb-3 bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl">
        SAS Officials List (Jr. Accountants)
      </h1>
      <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">
        Search and explore the Rajasthan Subordinate Accounts Service list from the official workbook.
      </p>
      <p className="mb-8 inline-flex max-w-full items-center rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-medium text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/60 dark:text-orange-200">
        <span className="mr-2 text-orange-500 dark:text-orange-300">Source:</span>
        <span className="break-all">{EXCEL_RELATIVE_PATH}</span>
      </p>

      {cleanSheets.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No sheets found in the Excel file.
        </p>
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