import FileActions from "@/components/FileActions";

export type DocumentLink = {
  name: string;
  href: string;
};

export default function DocumentList({ items }: { items: DocumentLink[] }) {
  if (items.length === 0) {
    return <p className="document-empty">No documents are available in this section.</p>;
  }

  return (
    <ul className="document-list" aria-label="Available PDF documents">
      {items.map((item, index) => (
        <li className="document-row" key={`${item.href}-${item.name}`}>
          <span className="document-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          <span className="document-mark" aria-hidden="true">PDF</span>
          <span className="document-name" title={item.name}>{item.name}</span>
          <FileActions href={item.href} name={item.name} compact />
        </li>
      ))}
    </ul>
  );
}
