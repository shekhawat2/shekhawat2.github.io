import { readdir } from "node:fs/promises";
import path from "node:path";
import DocumentList from "@/components/DocumentList";

const orderGroups = [
  { title: "CBEO Kotputli Sanction Orders", folder: "SNA202526/KTPSanctions", tone: "orders" },
  { title: "ADPC Jaipur Sanction", folder: "SNA202526/ADPCJaipurSanctions", tone: "adpc" },
  { title: "Guidelines 2025-26", folder: "SNA202526/Guidelines", tone: "guidelines" },
  { title: "Guidelines 2024-25", folder: "SNA202425/Guidelines", tone: "archive" },
] as const;

export default async function SnaPage() {
  const groups = await Promise.all(orderGroups.map(async ({ title, folder, tone }) => {
    const relativePath = `SNA/${folder}`;
    const directory = path.join(process.cwd(), "public/files", relativePath);
    let names: string[] = [];
    try {
      names = await readdir(directory);
    } catch {
      // Older sanction folders can be absent in a deployment snapshot.
    }
    const items = names
      .filter((name) => name.toLowerCase().endsWith(".pdf"))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ name: name.replace(/\.pdf$/i, ""), href: `/files/${relativePath}/${name}` }));
    return { title, tone, items };
  }));

  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">SCHOOL EDUCATION · SNA ARCHIVE</span>
        <h1>SNA 2025-26 <em>orders.</em></h1>
        <p>Browse Kotputli and ADPC Jaipur orders alongside current and archived SNA guidance.</p>
      </header>
      <div className="resource-year-grid resource-year-grid-wide">
        {groups.map(({ title, tone, items }) => (
          <section className={`resource-year resource-year-${tone}`} key={title}>
            <div className="resource-year-heading">
              <span className="resource-year-label">DOCUMENT COLLECTION</span>
              <h2>{title}</h2>
              <span className="resource-count">{String(items.length).padStart(2, "0")} files</span>
            </div>
            <DocumentList items={items} />
          </section>
        ))}
      </div>
    </div>
  );
}
