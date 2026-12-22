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
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">CONTENT LIBRARY · REFERENCE</span>
        <h1>Books & formats <em>reference.</em></h1>
        <p>Official books, forms, and formats for reference and download.</p>
      </header>

      <div className="resource-year-grid resource-year-grid-wide">
        <section className={`resource-year resource-year-books`}>
          <div className="resource-year-heading">
            <span className="resource-year-label">PUBLICATIONS</span>
            <h2>Books (पुस्तकें)</h2>
            <span className="resource-count">{String(books.length).padStart(2, "0")} files</span>
          </div>
          <DocumentList items={books} />
        </section>
        <section className={`resource-year resource-year-formats`}>
          <div className="resource-year-heading">
            <span className="resource-year-label">PUBLICATIONS</span>
            <h2>Formats (प्रारूप)</h2>
            <span className="resource-count">{String(formats.length).padStart(2, "0")} files</span>
          </div>
          <DocumentList items={formats} />
        </section>
      </div>
    </div>
  );
}
