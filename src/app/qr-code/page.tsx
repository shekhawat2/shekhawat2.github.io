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

  return (
    <>
      <main className="mx-auto w-full max-w-7xl px-2 py-6 sm:px-4 sm:py-10">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <header className="bg-gradient-to-r from-emerald-700 to-teal-600 px-6 py-7 text-white sm:px-8">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-100">Free browser tool</p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">QR Code Generator</h1>
            <p className="mt-2 max-w-xl text-emerald-50">Turn any link or text into a QR code and download it as an SVG.</p>
          </header>

          <div className="grid gap-8 p-4 sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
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
                className="w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/15 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              />
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Paste a URL or enter any text you want to share.</p>

              <label htmlFor="qr-filename" className="mb-2 mt-6 block text-sm font-semibold text-slate-800 dark:text-slate-100">
                Download filename
              </label>
              <input
                id="qr-filename"
                value={filename}
                onChange={(event) => setFilename(event.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/15 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              />

              {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">{error}</p>}

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={generate}
                  className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40 disabled:cursor-wait disabled:opacity-60"
                  disabled={isGenerating}
                >
                  {isGenerating ? "Generating…" : "Generate QR code"}
                </button>
                <button
                  type="button"
                  onClick={download}
                  disabled={!svg}
                  className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-400/30 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  Download SVG
                </button>
              </div>
            </div>

            <aside className="flex min-h-[260px] min-w-0 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center dark:border-slate-600 dark:bg-slate-800/60 sm:p-5">
              {svg ? (
                <div className="w-full max-w-[320px] min-w-0 overflow-hidden rounded-xl bg-white p-3 shadow-sm [&_svg]:block [&_svg]:h-auto [&_svg]:max-w-full [&_svg]:w-full" aria-label="Generated QR code" dangerouslySetInnerHTML={{ __html: svg }} />
              ) : (
                <>
                  <div className="mb-4 grid h-20 w-20 grid-cols-3 gap-1 rounded-xl bg-white p-2 shadow-sm" aria-hidden="true">
                    {[1, 1, 0, 1, 0, 1, 0, 1, 1].map((filled, i) => <span key={i} className={`rounded-sm ${filled ? "bg-emerald-700" : "bg-emerald-100"}`} />)}
                  </div>
                  <p className="font-semibold text-slate-700 dark:text-slate-200">Your QR code appears here</p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Enter content and select Generate.</p>
                </>
              )}
            </aside>
          </div>
          <footer className="border-t border-slate-200 px-6 py-4 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400 sm:px-8">
            Your content is encoded locally in your browser and is not sent to this site.
          </footer>
        </section>
      </main>
    </>
  );
}
