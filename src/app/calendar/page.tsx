import PDFViewer from "../../components/PDFViewer";

export default function CalendarPage() {
  const rawPath = "/files/calendar/Raj Calendar 2026.pdf";
  const pdfPath = encodeURI(rawPath);

  return (
    <main className="mx-auto p-4">
      <h1 className="text-2xl font-semibold mb-4">Calendar 2026</h1>

      <div className="flex justify-center">
        <div className="w-full max-w-4xl">
          <PDFViewer src={pdfPath} />
        </div>
      </div>

      <p className="mt-3">
        If the PDF does not render, <a href={pdfPath} target="_blank" rel="noreferrer">open it in a new tab</a>.
      </p>
    </main>
  );
}
