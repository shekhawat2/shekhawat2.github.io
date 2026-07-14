import fs from "fs";
import path from "path";

export default function GuidelinesPage() {
//  const filesDirectory = path.join(process.cwd(), "public/files/SNA/SNA202526/KTPSanctions");
  const formatsDirectory2526 = path.join(process.cwd(), "public/files/SNA/SNA202526/Guidelines");
  const formatsDirectory2627 = path.join(process.cwd(), "public/files/SNA/SNA202627/Guidelines");
  const FormatsDirectory2425 = path.join(process.cwd(), "public/files/SNA/SNA202425/Guidelines");
//  const fileNames = fs.readdirSync(filesDirectory);
  const formatsNames2627 = fs.readdirSync(formatsDirectory2627);
  const formatsNames2526 = fs.readdirSync(formatsDirectory2526);
  const FormatsNames2425 = fs.readdirSync(FormatsDirectory2425);
 // const pdfFiles = fileNames.filter((file) => file.endsWith(".pdf"));
  const formatsFiles2627 = formatsNames2627.filter((file) => file.endsWith(".pdf"));
  const formatsFiles2526 = formatsNames2526.filter((file) => file.endsWith(".pdf"));
  const FormatsFiles2425 = FormatsNames2425.filter((file) => file.endsWith(".pdf"));

  return (
    <div className="flex-grow p-2">
      <h1 className="mb-8 text-center bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
        Samagra Shiksha SNA Guidelines
      </h1>

      <section className="mb-8 rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-purple-50 p-6 shadow-lg shadow-violet-100 dark:border-violet-900/70 dark:bg-gradient-to-br dark:from-violet-950 dark:via-slate-950 dark:to-purple-950 dark:shadow-black/30">
        <h2 className="mb-4 text-2xl font-bold text-violet-700 dark:text-violet-300">Guidelines 2026-27</h2>
        <ul className="space-y-4">
          {formatsFiles2627.map((file, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-4 rounded-xl border border-violet-100 bg-white p-4 shadow-sm dark:border-violet-900/60 dark:bg-slate-900/90"
            >
              <span className="max-w-[60%] break-words text-base font-medium text-slate-800 dark:text-slate-100">
                {file.replace(/\.pdf$/, '')}
              </span>
              <div className="flex gap-2">
                <a
                  href={`/files/SNA/SNA202627/Guidelines/${file}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md bg-violet-600 px-3 py-1 text-xs text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-400"
                >
                  View
                </a>
                <a
                  href={`/files/SNA/SNA202627/Guidelines/${file}`}
                  download
                  className="rounded-md border border-violet-600 px-3 py-1 text-xs text-violet-700 hover:bg-violet-50 dark:border-violet-400 dark:text-violet-200 dark:hover:bg-violet-950/60"
                >
                  Download
                </a>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-8 rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 p-6 shadow-lg shadow-orange-100 dark:border-orange-900/70 dark:bg-gradient-to-br dark:from-orange-950 dark:via-slate-950 dark:to-amber-950 dark:shadow-black/30">
        <h2 className="mb-4 text-2xl font-bold text-orange-700 dark:text-orange-300">Guidelines 2025-26</h2>
        <ul className="space-y-4">
          {formatsFiles2526.map((file, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-4 rounded-xl border border-orange-100 bg-white p-4 shadow-sm dark:border-orange-900/60 dark:bg-slate-900/90"
            >
              <span className="max-w-[60%] break-words text-base font-medium text-slate-800 dark:text-slate-100">
                {file.replace(/\.pdf$/, '')}
              </span>
              <div className="flex gap-2">
                <a
                  href={`/files/SNA/SNA202526/Guidelines/${file}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md bg-orange-600 px-3 py-1 text-xs text-white hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-400"
                >
                  View
                </a>
                <a
                  href={`/files/SNA/SNA202526/Guidelines/${file}`}
                  download
                  className="rounded-md border border-orange-600 px-3 py-1 text-xs text-orange-700 hover:bg-orange-50 dark:border-orange-400 dark:text-orange-200 dark:hover:bg-orange-950/60"
                >
                  Download
                </a>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-cyan-50 p-6 shadow-lg shadow-sky-100 dark:border-sky-900/70 dark:bg-gradient-to-br dark:from-sky-950 dark:via-slate-950 dark:to-cyan-950 dark:shadow-black/30">
        <h2 className="mb-4 text-2xl font-bold text-sky-700 dark:text-sky-300">Guidelines 2024-25</h2>
        <ul className="space-y-4">
          {FormatsFiles2425.map((file, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-4 rounded-xl border border-sky-100 bg-white p-4 shadow-sm dark:border-sky-900/60 dark:bg-slate-900/90"
            >
              <span className="max-w-[60%] break-words text-base font-medium text-slate-800 dark:text-slate-100">
                {file.replace(/\.pdf$/, '')}
              </span>
              <div className="flex gap-2">
                <a
                  href={`/files/SNA/SNA202425/Guidelines/${file}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md bg-sky-600 px-3 py-1 text-xs text-white hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400"
                >
                  View
                </a>
                <a
                  href={`/files/SNA/SNA202425/Guidelines/${file}`}
                  download
                  className="rounded-md border border-sky-600 px-3 py-1 text-xs text-sky-700 hover:bg-sky-50 dark:border-sky-400 dark:text-sky-200 dark:hover:bg-sky-950/60"
                >
                  Download
                </a>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
