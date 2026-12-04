"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";

// Minimal local PDF types to avoid `any` in this component.
type PageViewport = { width: number; height: number };
type PdfPageProxy = {
  getViewport: (opts: { scale: number }) => PageViewport;
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: PageViewport }) => { promise: Promise<void> };
  getTextContent: () => Promise<{ items?: Array<{ str: string }> }>;
};

type PdfDocumentProxy = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPageProxy>;
};

type Props = {
  src: string;
  className?: string;
  initialZoom?: number;
};

export default function PDFViewer({ src, className, initialZoom = 1 }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfRef = useRef<PdfDocumentProxy | null>(null);
  const pdfSrcRef = useRef<string | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const lastWidthRef = useRef<number | null>(null);
  const renderDebounce = useRef<number | null>(null);

  const [zoom, setZoom] = useState<number>(initialZoom);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<number[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [numPages, setNumPages] = useState<number>(0);
  const [, setCurrentSearchIndex] = useState<number>(-1);
  const [renderFailure, setRenderFailure] = useState<{ src: string; message: string } | null>(null);
  const error = renderFailure?.src === src ? renderFailure.message : null;

  const renderPdf = useCallback(async () => {
    // Ensure worker is set synchronously before calling getDocument
    try {
      GlobalWorkerOptions.workerSrc = GlobalWorkerOptions.workerSrc ||
        "https://unpkg.com/pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs";
    } catch {
      // ignore if GlobalWorkerOptions isn't available yet
    }

    const container = containerRef.current;
    if (!container) return;

    const containerWidth = container.clientWidth || 800;
    lastWidthRef.current = containerWidth;

    // cancel any previous render in progress and create a new abort controller
    try {
      renderAbortRef.current?.abort();
    } catch {}
    const ac = new AbortController();
    renderAbortRef.current = ac;
    const signal = ac.signal;
    const wrapper = document.createElement("div");
    wrapper.style.width = "100%";

    try {
      if (pdfSrcRef.current !== src) {
        pdfRef.current = null;
        pdfSrcRef.current = src;
      }

      if (!pdfRef.current) {
        const loadingTask = getDocument(src);
        // loadingTask.promise resolves to the PDF document proxy
        pdfRef.current = (await loadingTask.promise) as PdfDocumentProxy;
      }

      const pdf = pdfRef.current as PdfDocumentProxy;
      setNumPages(pdf.numPages || 0);

      const renderPromises: Array<Promise<unknown>> = [];

      // center canvases inside wrapper so px widths look nice
      wrapper.style.display = "flex";
      wrapper.style.flexDirection = "column";
      wrapper.style.alignItems = "center";

      for (let i = 1; i <= pdf.numPages; i++) {
        if (signal.aborted) break;
        const page = await pdf.getPage(i);

        const viewport = page.getViewport({ scale: 1 });
        const targetScale = (containerWidth / viewport.width) * zoom;
        const scaledViewport = page.getViewport({ scale: targetScale });

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");

        const outputScale = Math.max(1, window.devicePixelRatio || 1);
        const cssWidth = Math.floor(scaledViewport.width);
        const cssHeight = Math.floor(scaledViewport.height);

        canvas.width = Math.floor(cssWidth * outputScale);
        canvas.height = Math.floor(cssHeight * outputScale);
        canvas.style.width = cssWidth + "px";
        canvas.style.height = cssHeight + "px";
        canvas.style.display = "block";
        canvas.style.marginBottom = "12px";

        wrapper.appendChild(canvas);

        if (!context) continue;
        // compensate for high DPR so rendering is crisp
        context.setTransform(outputScale, 0, 0, outputScale, 0, 0);
        const task = page.render({ canvasContext: context, viewport: scaledViewport }).promise;
        renderPromises.push(task);
      }

      // wait for all pages to finish rendering, then swap atomically
      await Promise.all(renderPromises);
      if (signal.aborted) return;

      container.replaceChildren(wrapper);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setRenderFailure({ src, message: msg });
      console.error("PDFViewer render error:", err);
    }
  }, [src, zoom]);

  useEffect(() => {
    renderPdf();

    const ro = new ResizeObserver(() => {
      if (renderDebounce.current) window.clearTimeout(renderDebounce.current);
      renderDebounce.current = window.setTimeout(() => renderPdf(), 120);
    });

    if (containerRef.current) ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      if (renderDebounce.current) window.clearTimeout(renderDebounce.current);
      try {
        renderAbortRef.current?.abort();
      } catch {}
      renderAbortRef.current = null;
    };
  }, [renderPdf]);

  function changeZoom(delta: number) {
    setRenderFailure(null);
    setZoom((z) => {
      const next = Math.min(4, Math.max(0.25, +(z + delta).toFixed(2)));
      lastWidthRef.current = null;
      return next;
    });
  }

  function fitWidth() {
    setRenderFailure(null);
    setZoom(1);
    lastWidthRef.current = null;
  }

  function actualSize() {
    setZoom(1);
    lastWidthRef.current = null;
  }

  const scrollToPage = (pageNum: number) => {
    const container = containerRef.current;
    if (!container) return;
    const canvases = container.querySelectorAll("canvas");
    const idx = pageNum - 1;
    const canvas = canvases[idx] as HTMLCanvasElement | undefined;
    if (canvas) {
      canvas.scrollIntoView({ behavior: "smooth", block: "center" });
      canvas.style.boxShadow = "0 0 0 3px rgba(59,130,246,0.6)";
      setTimeout(() => {
        canvas.style.boxShadow = "";
      }, 1600);
    }
  };

  const performSearch = async (query: string) => {
    if (!query) {
      setSearchResults([]);
      setCurrentSearchIndex(-1);
      return;
    }

    setIsSearching(true);
    try {
      if (!pdfRef.current) {
        const loadingTask = getDocument(src);
        pdfRef.current = (await loadingTask.promise) as PdfDocumentProxy;
      }

      const pdf = pdfRef.current as PdfDocumentProxy;
      const matches: number[] = [];

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const text = (textContent.items ?? []).map((it) => it.str).join(" ");
        if (text.toLowerCase().includes(query.toLowerCase())) matches.push(i);
      }

      setSearchResults(matches);
      if (matches.length) {
        setCurrentSearchIndex(0);
        scrollToPage(matches[0]);
      } else {
        setCurrentSearchIndex(-1);
      }
    } catch (err) {
      console.error("PDF search error:", err);
    } finally {
      setIsSearching(false);
    }
  };

  function nextSearchResult() {
    if (!searchResults.length) return;
    setCurrentSearchIndex((cur) => {
      const next = cur < 0 ? 0 : (cur + 1) % searchResults.length;
      scrollToPage(searchResults[next]);
      return next;
    });
  }

  function prevSearchResult() {
    if (!searchResults.length) return;
    setCurrentSearchIndex((cur) => {
      const prev = cur <= 0 ? searchResults.length - 1 : cur - 1;
      scrollToPage(searchResults[prev]);
      return prev;
    });
  }

  function handleDownload() {
    try {
      const a = document.createElement("a");
      a.href = src;
      const parts = src.split("/");
      a.download = decodeURIComponent(parts.at(-1) || "document.pdf");
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      window.open(src, "_blank");
    }
  }

  function handleOpen() {
    window.open(src, "_blank");
  }

  async function handlePrint() {
    // Prefer printing via a hidden iframe (keeps user on the same tab).
    try {
      const container = containerRef.current;
      const canvases = container ? Array.from(container.querySelectorAll("canvas")) as HTMLCanvasElement[] : [];

      if (canvases.length > 0) {
        const iframe = document.createElement("iframe");
        iframe.style.position = "fixed";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        iframe.style.visibility = "hidden";
        document.body.appendChild(iframe);

        const doc = iframe.contentWindow?.document;
        if (!doc) {
          try { document.body.removeChild(iframe); } catch {}
          window.open(src, "_blank");
          return;
        }

        let html = `<!doctype html><html><head><meta charset="utf-8"><title>Print PDF</title><style>html,body{height:100%;margin:0}img{display:block;width:100%;page-break-after:always}</style></head><body>`;
        for (const c of canvases) {
          try {
            const dataUrl = c.toDataURL("image/png");
            html += `<img src="${dataUrl}" alt="page"/>`;
          } catch (e) {
            console.error("Canvas toDataURL failed:", e);
          }
        }
        html += `</body></html>`;

        doc.open();
        doc.write(html);
        doc.close();

        // print after a short delay so images load
        const win = iframe.contentWindow;
        setTimeout(() => {
          try {
            win?.focus();
            win?.print();
          } catch (e) {
            console.error("Iframe print failed:", e);
            window.open(src, "_blank");
          } finally {
            setTimeout(() => { try { document.body.removeChild(iframe); } catch {} }, 1500);
          }
        }, 500);

        return;
      }

      // If canvases aren't available, embed the PDF in a hidden iframe and print
      const resp = await fetch(src);
      if (!resp.ok) throw new Error(`Fetch failed: ${resp.status}`);
      const pdfBlob = await resp.blob();
      const pdfUrl = URL.createObjectURL(pdfBlob);

      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.style.visibility = "hidden";
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc) {
        window.open(pdfUrl, "_blank");
        setTimeout(() => URL.revokeObjectURL(pdfUrl), 20000);
        return;
      }

      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Print PDF</title><style>html,body{height:100%;margin:0}</style></head><body><embed src="${pdfUrl}" type="application/pdf" width="100%" height="100%"></embed></body></html>`;
      doc.open();
      doc.write(html);
      doc.close();

      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch (e) {
          console.error("Iframe PDF print failed:", e);
          window.open(pdfUrl, "_blank");
        } finally {
          setTimeout(() => { try { document.body.removeChild(iframe); } catch {} }, 1500);
          try { URL.revokeObjectURL(pdfUrl); } catch {}
        }
      }, 500);

    } catch (err) {
      console.error("Print fetch error:", err);
      window.open(src, "_blank");
    }
  }

  return (
    <div className={className ?? "w-full"}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1 w-full sm:w-auto justify-start">
          <button
            type="button"
            onClick={() => changeZoom(-0.1)}
            className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            aria-label="Zoom out"
            title="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => changeZoom(0.1)}
            className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            aria-label="Zoom in"
            title="Zoom in"
          >
            +
          </button>
          <button type="button" onClick={fitWidth} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" title="Fit width">
            Fit
          </button>
          <button type="button" onClick={actualSize} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" title="Actual size">
            100%
          </button>
          <div className="px-2 py-1">Zoom: {(zoom * 100).toFixed(0)}%</div>
        </div>

        <div className="flex items-center gap-1 flex-1 min-w-0 w-full sm:w-auto justify-center">
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search text"
            className="px-2 py-1 border rounded flex-1 min-w-0"
            aria-label="Search text"
          />
          <button
            type="button"
            onClick={() => performSearch(searchQuery)}
            className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            disabled={isSearching}
          >
            Find
          </button>
          <button type="button" onClick={prevSearchResult} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" title="Previous result">
            ‹
          </button>
          <button type="button" onClick={nextSearchResult} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" title="Next result">
            ›
          </button>
          <div className="text-sm text-gray-600 ml-2">
            {isSearching ? "Searching…" : searchResults.length ? `${searchResults.length} pages` : ""}
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button type="button" onClick={handleOpen} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
            Open
          </button>
          <button type="button" onClick={handleDownload} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
            Save
          </button>
          <button type="button" onClick={handlePrint} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
            Print
          </button>
        </div>

      </div>

      {error ? (
        <div className="mb-3 p-3 bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-200 rounded">
          <div className="font-medium">Failed to load PDF</div>
          <div className="text-sm mt-1 break-words">{error}</div>
          <div className="mt-2">
            <button type="button" onClick={handleOpen} className="px-2 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded">
              Open in new tab
            </button>
          </div>
        </div>
      ) : null}

      <div ref={containerRef} className="flex flex-col w-full" style={{ minHeight: "50vh" }} />

      <div className="mt-2 text-sm text-gray-600">{numPages ? `${numPages} pages` : ""}</div>
    </div>
  );
}
