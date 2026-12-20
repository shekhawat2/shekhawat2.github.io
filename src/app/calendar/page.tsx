import PDFViewer from "../../components/PDFViewer";

export default function CalendarPage() {
  const pdfPath = encodeURI("/files/calendar/Raj Calendar 2026.pdf");

  return (
    <main className="calendar-page">
      <header className="resource-page-heading">
        <span className="eyebrow">RAJASTHAN · 2026</span>
        <h1>Official <em>calendar.</em></h1>
        <p>View the 2026 Rajasthan calendar below. The viewer includes page navigation, search, zoom, print, and download controls.</p>
      </header>
      <section className="calendar-viewer-section">
        <div className="calendar-viewer-heading">
          <div><span className="about-section-index">REFERENCE DOCUMENT</span><h2>Calendar 2026</h2></div>
        </div>
        <PDFViewer src={pdfPath} />
        <p className="calendar-fallback">If the PDF does not render, <a href={pdfPath} target="_blank" rel="noreferrer">open it in a new tab</a>.</p>
      </section>
    </main>
  );
}
