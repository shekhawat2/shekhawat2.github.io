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
          <div className="document-actions">
            <a href={item.href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.name}`}>Open <span aria-hidden="true">↗</span></a>
            <a href={item.href} download aria-label={`Download ${item.name}`}>Download <span aria-hidden="true">↓</span></a>
          </div>
        </li>
      ))}
    </ul>
  );
}
