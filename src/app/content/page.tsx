import { readdir } from "node:fs/promises";
import path from "path";

export default async function ContentPage() {
  const filesDirectory = path.join(process.cwd(), "public/files/books");
  const formatsDirectory = path.join(process.cwd(), "public/files/formats");
  const [fileNames, formatsNames] = await Promise.all([
    readdir(filesDirectory),
    readdir(formatsDirectory),
  ]);

  const pdfFiles = fileNames
    .filter((file) => file.endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b));
  const formatsFiles = formatsNames
    .filter((file) => file.endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b));

  return (
    <div className="flex-grow p-2">
      <h1 className="mb-5 text-center bg-gradient-to-r from-blue-600 via-indigo-500 to-violet-500 bg-clip-text text-2xl font-extrabold text-transparent dark:from-blue-300 dark:via-indigo-200 dark:to-violet-300 sm:mb-8 sm:text-4xl max-[1024px]:landscape:text-2xl">
        Content Library
      </h1>

      <section className="mb-6 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4 shadow-lg shadow-blue-100 dark:border-blue-900/70 dark:from-blue-950 dark:via-slate-950 dark:to-indigo-950 dark:shadow-black/30 sm:mb-8 sm:p-6">
        <h2 className="mb-3 text-xl font-bold text-blue-700 dark:text-blue-300 sm:mb-4 sm:text-2xl max-[1024px]:landscape:text-xl">Books (पुस्तकें)</h2>
        {pdfFiles.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">No books available.</p>
        ) : (
          <ul className="space-y-3 sm:space-y-4">
            {pdfFiles.map((file) => (
              <li
                key={file}
                className="flex items-center justify-between gap-2 rounded-xl border border-blue-100 bg-white p-3 shadow-sm dark:border-blue-900/60 dark:bg-slate-900/90 sm:gap-4 sm:p-4"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-slate-100 sm:max-w-[65%] sm:text-base max-[1024px]:landscape:text-sm">
                  {file.replace(/\.pdf$/, '')}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={`/files/books/${file}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
                  >
                    View
                  </a>
                  <a
                    href={`/files/books/${file}`}
                    download
                    className="rounded-md border border-blue-600 px-3 py-1.5 text-xs text-blue-700 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-200 dark:hover:bg-blue-950/60"
                  >
                    Download
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-purple-50 p-4 shadow-lg shadow-violet-100 dark:border-violet-900/70 dark:from-violet-950 dark:via-slate-950 dark:to-purple-950 dark:shadow-black/30 sm:p-6">
        <h2 className="mb-3 text-xl font-bold text-violet-700 dark:text-violet-300 sm:mb-4 sm:text-2xl max-[1024px]:landscape:text-xl">Formats (प्रारूप)</h2>
        {formatsFiles.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">No formats available.</p>
        ) : (
          <ul className="space-y-3 sm:space-y-4">
            {formatsFiles.map((file) => (
              <li
                key={file}
                className="flex items-center justify-between gap-2 rounded-xl border border-violet-100 bg-white p-3 shadow-sm dark:border-violet-900/60 dark:bg-slate-900/90 sm:gap-4 sm:p-4"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-slate-100 sm:max-w-[65%] sm:text-base max-[1024px]:landscape:text-sm">
                  {file.replace(/\.pdf$/, '')}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={`/files/formats/${file}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md bg-violet-600 px-3 py-1.5 text-xs text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-400"
                  >
                    View
                  </a>
                  <a
                    href={`/files/formats/${file}`}
                    download
                    className="rounded-md border border-violet-600 px-3 py-1.5 text-xs text-violet-700 hover:bg-violet-50 dark:border-violet-400 dark:text-violet-200 dark:hover:bg-violet-950/60"
                  >
                    Download
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
