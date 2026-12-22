"use client";

import QRCode from "qrcode";
import { useCallback, useState } from "react";

export default function QrCodePage() {
  const [content, setContent] = useState("");
  const [filename, setFilename] = useState("my_qr.svg");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  const generate = useCallback(() => {
    const value = content.trim();
    if (!value) {
      setSvg("");
      setError("Enter a link or text to create your QR code.");
      return;
    }
    setIsGenerating(true);
    setError("");
    QRCode.toString(value, { type: "svg", errorCorrectionLevel: "M", margin: 4, width: 320 })
      .then((result) => setSvg(result))
      .catch(() => {
        setSvg("");
        setError("Could not create a QR code for this content. Try a shorter link or text.");
      })
      .finally(() => setIsGenerating(false));
  }, [content]);

  const download = () => {
    if (!svg) return;
    const safeName = filename.trim().replace(/[\\/:*?"<>|]/g, "_") || "my_qr.svg";
    const finalName = safeName.toLowerCase().endsWith(".svg") ? safeName : `${safeName}.svg`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = finalName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const cardStyle = {
    borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 24%, var(--line))',
    backgroundColor: 'var(--surface)',
  };

  return (
    <main className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">TOOLS · QR CODE GENERATOR</span>
        <h1>QR Code <em>generator.</em></h1>
        <p>Turn any link or text into a QR code and download it as an SVG. Encoded locally in your browser.</p>
      </header>

      <section className={`rounded-2xl border p-2 sm:p-3`} style={cardStyle}>
        <header className="pb-4 border-b border-line-surface mb-4 sm:mb-6">
          <p className="text-[10px] font-semibold uppercase tracking-[.15em] text-slate-600 dark:text-slate-400">Free browser tool</p>
          <h1 className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight">QR Code Generator</h1>
        </header>

        <div className="grid gap-4 sm:gap-6 p-2 sm:p-4 md:grid-cols-[minmax(0,1fr)_minmax(280px,380px)]">
          <div>
            <label htmlFor="qr-content" className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-100">
              Link or text
            </label>
            <textarea
              id="qr-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="https://example.com"
              rows={5}
              className="w-full resize-y rounded-lg border px-3 py-2 text-base shadow-sm focus:outline-none focus:ring-2 focus-visible:ring-2"
              style={{
                borderColor: 'var(--line)',
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--foreground)',
              }}
            />
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Paste a URL or enter any text you want to share.</p>

            <label htmlFor="qr-filename" className="mb-2 mt-5 block text-sm font-semibold text-slate-800 dark:text-slate-100">
              Download filename
            </label>
            <input
              id="qr-filename"
              value={filename}
              onChange={(event) => setFilename(event.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-base shadow-sm focus:outline-none focus:ring-2 focus-visible:ring-2"
              style={{
                borderColor: 'var(--line)',
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--foreground)',
              }}
            />

            {error && <p role="alert" className="mt-4 rounded-lg border px-3 py-2 text-sm" style={{
              borderColor: '#c84646',
              backgroundColor: 'color-mix(in srgb, rgb(200 70 70) 8%, var(--surface))',
              color: '#c84646',
            }}>{error}</p>}

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={generate}
                className="rounded-lg px-5 py-3 font-semibold text-white transition hover:opacity-95 disabled:opacity-70 disabled:cursor-not-allowed"
                disabled={isGenerating}
                style={{ backgroundColor: 'var(--route-accent, var(--accent))' }}
              >
                {isGenerating ? "Generating…" : "Generate QR code"}
              </button>
              <button
                type="button"
                onClick={download}
                disabled={!svg}
                className="rounded-lg border px-5 py-3 font-semibold transition hover:bg-surface-raised disabled:opacity-70 disabled:cursor-not-allowed"
                style={{
                  borderColor: 'var(--line)',
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--foreground)',
                }}
              >
                Download SVG
              </button>
            </div>
          </div>

          <aside className="flex min-h-[260px] min-w-0 flex-col items-center justify-center rounded-lg border p-2 sm:p-3" style={cardStyle}>
            {svg ? (
              <div className="w-full max-w-[320px] min-w-0 overflow-hidden rounded-lg bg-white p-3 shadow-sm [&_svg]:block [&_svg]:h-auto [&_svg]:max-w-full [&_svg]:w-full" aria-label="Generated QR code" dangerouslySetInnerHTML={{ __html: svg }} />
            ) : (
              <>
                <div className="mb-4 grid h-20 w-20 grid-cols-3 gap-1 rounded-lg bg-white p-2 shadow-sm" aria-hidden="true">
                  {[1, 1, 0, 1, 0, 1, 0, 1, 1].map((filled, i) => <span key={i} className={`rounded-sm ${filled ? "bg-surface" : "bg-surface-raised"}`} />)}
                </div>
                <p className="font-semibold text-slate-800 dark:text-slate-100">Your QR code appears here</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Enter content and select Generate.</p>
              </>
            )}
          </aside>
        </div>
        <footer className="mt-4 border-t border-line-surface pt-4 px-2 sm:px-4 text-sm text-slate-600 dark:text-slate-400">
          Your content is encoded locally in your browser and is not sent to this site.
        </footer>
      </section>
    </main>
  );
}
