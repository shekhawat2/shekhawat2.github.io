import { readdir } from "node:fs/promises";
import path from "path";
import DocumentList from "@/components/DocumentList";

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
  const books = pdfFiles.map((file) => ({ name: file.replace(/\.pdf$/i, ""), href: `/files/books/${file}` }));
  const formats = formatsFiles.map((file) => ({ name: file.replace(/\.pdf$/i, ""), href: `/files/formats/${file}` }));

  return (
    <div className="flex-grow p-2">
      <h1 className="mb-5 text-center bg-gradient-to-r from-blue-600 via-indigo-500 to-violet-500 bg-clip-text text-2xl font-extrabold text-transparent dark:from-blue-300 dark:via-indigo-200 dark:to-violet-300 sm:mb-8 sm:text-4xl max-[1024px]:landscape:text-2xl">
        Content Library
      </h1>

      <section className="mb-6 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4 shadow-lg shadow-blue-100 dark:border-blue-900/70 dark:from-blue-950 dark:via-slate-950 dark:to-indigo-950 dark:shadow-black/30 sm:mb-8 sm:p-6">
        <h2 className="mb-3 text-xl font-bold text-blue-700 dark:text-blue-300 sm:mb-4 sm:text-2xl max-[1024px]:landscape:text-xl">Books (पुस्तकें)</h2>
        <DocumentList items={books} />
      </section>

      <section className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-purple-50 p-4 shadow-lg shadow-violet-100 dark:border-violet-900/70 dark:from-violet-950 dark:via-slate-950 dark:to-purple-950 dark:shadow-black/30 sm:p-6">
        <h2 className="mb-3 text-xl font-bold text-violet-700 dark:text-violet-300 sm:mb-4 sm:text-2xl max-[1024px]:landscape:text-xl">Formats (प्रारूप)</h2>
        <DocumentList items={formats} />
      </section>
    </div>
  );
}
