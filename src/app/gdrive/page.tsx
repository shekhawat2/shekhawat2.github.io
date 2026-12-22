import GdriveFilesList from "@/components/GdriveFilesList";

export default function GdrivePage() {
  // We'll use the DocumentList pattern for a consistent, compact UI
  // The actual GDrive data comes from the client component
  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">GOOGLE DRIVE · REFERENCE</span>
        <h1>Google Drive <em>files.</em></h1>
        <p>Files shared through Google Drive, with direct open and download actions.</p>
      </header>

      <section className={`resource-year resource-year-drive`}>
        <div className="resource-year-heading">
          <span className="resource-year-label">AVAILABLE FILES</span>
          <h2>Google Drive files</h2>
        </div>
        <GdriveFilesList />
      </section>
    </div>
  );
}
