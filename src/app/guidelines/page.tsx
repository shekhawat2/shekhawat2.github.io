import { readdir } from "node:fs/promises";
import path from "node:path";
import DocumentList from "@/components/DocumentList";

const guidelineYears = [
  { year: "2026-27", folder: "SNA202627", tone: "current" },
  { year: "2025-26", folder: "SNA202526", tone: "previous" },
  { year: "2024-25", folder: "SNA202425", tone: "archive" },
] as const;

export default async function GuidelinesPage() {
  const groups = await Promise.all(guidelineYears.map(async ({ year, folder, tone }) => {
    const relativePath = path.join("SNA", folder, "Guidelines");
    const directory = path.join(process.cwd(), "public/files", relativePath);
    const names = await readdir(directory);
    const items = names
      .filter((name) => name.toLowerCase().endsWith(".pdf"))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({
        name: name.replace(/\.pdf$/i, ""),
        href: `/files/${relativePath.replaceAll(path.sep, "/")}/${name}`,
      }));
    return { year, tone, items };
  }));

  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">SAMAGRA SHIKSHA · REFERENCE</span>
        <h1>Samagra Shiksha SNA <em>guidelines.</em></h1>
        <p>Browse guidance by year, with direct viewing and download links for current and archived documents.</p>
      </header>

      <div className="resource-year-grid">
        {groups.map(({ year, tone, items }) => (
          <section className={`resource-year resource-year-${tone}`} key={year}>
            <div className="resource-year-heading">
              <span className="resource-year-label">GUIDELINES</span>
              <h2>{year === "2026-27" ? <>{year} — <a href="/guidelines/activity-wise">to see activity wise click here</a></> : year}</h2>
              <span className="resource-count">{String(items.length).padStart(2, "0")} files</span>
            </div>
            <DocumentList items={items} />
          </section>
        ))}
      </div>

    </div>
  );
}

