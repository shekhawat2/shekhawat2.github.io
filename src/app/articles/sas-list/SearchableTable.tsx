"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type RsacsRow = Record<string, string>;

type RsacsResponse = {
  name: string;
  headers: string[];
  rows: RsacsRow[];
  totalRows: number;
  matchedRows: number;
  counts: {
    aao1: number;
    aao2: number;
    jra: number;
  };
};

export type RsacsInitialData = RsacsResponse;

const INITIAL_PAGE_SIZE = 50;
const LOAD_MORE_PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 140;
const RENDER_BATCH_SIZE = 12;
const RENDER_BATCH_INTERVAL_MS = 0;
const LOAD_MORE_THROTTLE_MS = 200;

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

async function fetchRsacsRows(
  query: string,
  offset: number,
  signal: AbortSignal,
  isInitial: boolean = false
): Promise<RsacsResponse> {
  const params = new URLSearchParams();
  if (query) {
    params.set("q", query);
  }
  params.set("offset", String(offset));
  params.set("limit", String(isInitial ? INITIAL_PAGE_SIZE : LOAD_MORE_PAGE_SIZE));

  const response = await fetch(`/api/rsacs/rows?${params.toString()}`, {
    signal,
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error("Failed to load RSACS rows.");
  }

  return (await response.json()) as RsacsResponse;
}

// Module-level cache for in-flight requests to enable parallel preloading
const inFlightRequests = new Map<string, Promise<RsacsResponse>>();
const controllerMap = new Map<string, AbortController>();

export function preloadInitialRows(): void {
  const cacheKey = "__initial_load__";
  if (inFlightRequests.has(cacheKey)) {
    return;
  }

  const controller = new AbortController();
  controllerMap.set(cacheKey, controller);

  const promise = fetchRsacsRows("", 0, controller.signal, true).catch((error) => {
    if (error instanceof Error && error.name !== "AbortError") {
      console.warn("Preload error:", error);
    }
    throw error;
  });

  inFlightRequests.set(cacheKey, promise);
}

function getCachedOrFetch(
  query: string,
  offset: number,
  signal: AbortSignal,
  isInitial: boolean
): Promise<RsacsResponse> {
  if (isInitial && offset === 0 && query === "") {
    const cacheKey = "__initial_load__";
    if (inFlightRequests.has(cacheKey)) {
      return inFlightRequests.get(cacheKey)!;
    }
  }

  return fetchRsacsRows(query, offset, signal, isInitial);
}

export default function SearchableTable({ initialData }: { initialData?: RsacsInitialData }) {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sheetName, setSheetName] = useState(initialData?.name ?? "RSACS Cadre List");
  const [headers, setHeaders] = useState<string[]>(initialData?.headers ?? []);
  const [rows, setRows] = useState<RsacsRow[]>(initialData?.rows ?? []);
  const [totalRows, setTotalRows] = useState(initialData?.totalRows ?? 0);
  const [matchedRows, setMatchedRows] = useState(initialData?.matchedRows ?? 0);
  const [counts, setCounts] = useState(initialData?.counts ?? {
    aao1: 0,
    aao2: 0,
    jra: 0,
  });
  const [isInitialLoading, setIsInitialLoading] = useState(!initialData);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [displayCount, setDisplayCount] = useState(initialData?.rows.length ?? 0);
  const [error, setError] = useState<string | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const requestVersionRef = useRef(0);
  const lastLoadTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim().toLowerCase());
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (searchQuery === "" && initialData) {
      setSheetName(initialData.name);
      setHeaders(initialData.headers);
      setRows(initialData.rows);
      setTotalRows(initialData.totalRows);
      setMatchedRows(initialData.matchedRows);
      setCounts(initialData.counts);
      setDisplayCount(initialData.rows.length);
      setIsInitialLoading(false);
      setError(null);
      return;
    }

    const requestVersion = ++requestVersionRef.current;
    const controller = new AbortController();

    setIsInitialLoading(true);
    setIsLoadingMore(false);
    setDisplayCount(0);
    setRows([]);
    setHeaders([]);
    setTotalRows(0);
    setMatchedRows(0);
    setCounts({ aao1: 0, aao2: 0, jra: 0 });
    setError(null);

    void (async () => {
      try {
        const data = await getCachedOrFetch(searchQuery, 0, controller.signal, searchQuery === "");
        if (controller.signal.aborted || requestVersion !== requestVersionRef.current) {
          return;
        }

        setSheetName(data.name);
        setHeaders(data.headers);
        setRows(data.rows);
        setDisplayCount(Math.min(RENDER_BATCH_SIZE, data.rows.length));
        setTotalRows(data.totalRows);
        setMatchedRows(data.matchedRows);
        setCounts(data.counts);
      } catch (fetchError) {
        if (controller.signal.aborted || requestVersion !== requestVersionRef.current) {
          return;
        }

        const message = fetchError instanceof Error ? fetchError.message : "Failed to load RSACS rows.";
        setError(message);
      } finally {
        if (!controller.signal.aborted && requestVersion === requestVersionRef.current) {
          setIsInitialLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [initialData, searchQuery]);

  const postHeader = useMemo(
    () => headers.find((header) => normalizeHeader(header) === "post") ?? null,
    [headers]
  );

  const columnWidths = useMemo(() => {
    const widthByHeader: Record<string, { percentage: number; minWidth: number }> = {
      sno: { percentage: 1, minWidth: 1 },
      name: { percentage: 12, minWidth: 60 },
      post: { percentage: 1, minWidth: 65 },
      linkno: { percentage: 1, minWidth: 1 },
      dob: { percentage: 1, minWidth: 1 },
      presentposting: { percentage: 20, minWidth: 150 },
      joiningatpresentposting: { percentage: 1, minWidth: 1 },
      mobile: { percentage: 1, minWidth: 1 },
    };

    return headers.map((header) => {
      const normalizedHeader = normalizeHeader(header);
      const explicitWidth = widthByHeader[normalizedHeader];
      if (explicitWidth) return explicitWidth;

      return { percentage: 1, minWidth: 20 };
    });
  }, [headers]);

  const hasMore = rows.length < matchedRows;

  useEffect(() => {
    if (displayCount >= rows.length) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const scheduleNextBatch = () => {
      rafRef.current = requestAnimationFrame(() => {
        setDisplayCount((current) => Math.min(current + RENDER_BATCH_SIZE, rows.length));
        rafRef.current = null;
      });
    };

    if (rafRef.current === null) {
      scheduleNextBatch();
    }

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [displayCount, rows.length]);

  const loadMoreRows = useCallback(() => {
    if (!hasMore || isInitialLoading || isLoadingMore) {
      return;
    }

    const now = Date.now();
    if (now - lastLoadTimeRef.current < LOAD_MORE_THROTTLE_MS) {
      return;
    }
    lastLoadTimeRef.current = now;

    const requestVersion = requestVersionRef.current;
    const controller = new AbortController();

    setIsLoadingMore(true);

    void (async () => {
      try {
        const data = await fetchRsacsRows(searchQuery, rows.length, controller.signal, false);
        if (controller.signal.aborted || requestVersion !== requestVersionRef.current) {
          return;
        }

        setRows((currentRows) => [...currentRows, ...data.rows]);
        setDisplayCount((current) => Math.min(current + RENDER_BATCH_SIZE, rows.length + data.rows.length));
        setTotalRows(data.totalRows);
        setMatchedRows(data.matchedRows);
        setCounts(data.counts);
      } catch {
        if (controller.signal.aborted || requestVersion !== requestVersionRef.current) {
          return;
        }
      } finally {
        if (!controller.signal.aborted && requestVersion === requestVersionRef.current) {
          setIsLoadingMore(false);
        }
      }
    })();
  }, [hasMore, isInitialLoading, isLoadingMore, rows.length, searchQuery]);

  useEffect(() => {
    if (!hasMore || isInitialLoading || isLoadingMore || !loadMoreRef.current) {
      return;
    }

    const sentinel = loadMoreRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadMoreRows();
        }
      },
      {
        root: null,
        rootMargin: "400px 0px",
        threshold: 0.01,
      }
    );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [hasMore, isInitialLoading, isLoadingMore, loadMoreRows]);

  const resultText = searchQuery ? `${matchedRows} / ${totalRows} results` : `${totalRows} rows`;

  const visibleRows = rows.slice(0, displayCount);

  const renderedRows = useMemo(
    () =>
      visibleRows.map((row, rowIndex) => (
        <tr
          key={`${rowIndex}-${row.sno ?? rowIndex}`}
          className="border-b border-orange-100 transition-all duration-300 ease-out last:border-b-0 hover:bg-orange-50/60 dark:border-orange-900/60 dark:hover:bg-orange-950/30 animate-in fade-in-0 slide-in-from-top-1"
        >
          {headers.map((header, idx) => (
            <td
              key={`${rowIndex}-${header}`}
              className="border-r border-orange-100 px-1.5 py-1 align-top break-words overflow-hidden text-slate-900 last:border-r-0 dark:border-orange-900/60 dark:text-slate-100 sm:px-3 sm:py-1.5 will-change-transform"
              style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
            >
              {row[header] || "-"}
            </td>
          ))}
        </tr>
      )),
    [columnWidths, headers, visibleRows]
  );

  return (
    <section className="not-prose mx-1 rounded-lg border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 px-1 py-3 shadow-lg shadow-orange-100 dark:border-orange-900/70 dark:from-orange-950 dark:via-slate-950 dark:to-amber-950 dark:shadow-black/30">
      <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4 sm:gap-3">
        <h2 className="text-base font-bold text-orange-700 dark:text-orange-300 sm:text-xl max-[1024px]:landscape:text-base">
          {sheetName}
        </h2>
        <span className="rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/70 dark:text-orange-200">
          {totalRows} rows
        </span>
      </div>

      <div className="mb-4 flex flex-col gap-2">
        <input
          type="text"
          placeholder="Search by name, link no, post, mobile..."
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-500 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-900/70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400 sm:px-4 sm:py-2.5 sm:text-base max-[1024px]:landscape:text-sm"
        />
        <div className="grid grid-cols-3 gap-1.5 text-center text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-4 sm:gap-2">
          <p className="col-span-3 rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-center text-[11px] sm:col-span-1 sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            Rows: <span className="font-semibold">{resultText}</span>
          </p>
          <p className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-center sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            AAO-I: <span className="font-semibold">{counts.aao1}</span>
          </p>
          <p className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-center sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            AAO-II: <span className="font-semibold">{counts.aao2}</span>
          </p>
          <p className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] text-center sm:px-3 sm:py-1.5 sm:text-xs dark:border-orange-900/70 dark:bg-orange-950/40">
            JRA: <span className="font-semibold">{counts.jra}</span>
          </p>
        </div>
      </div>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : isInitialLoading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          Loading RSACS rows...
        </p>
      ) : headers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No sheets found in the RSACS Excel files.
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No results found for &quot;{searchInput}&quot;
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
            <table className="w-full border-collapse text-[11px] max-[1024px]:landscape:text-[11px] sm:text-sm" style={{ tableLayout: 'auto' }}>
              <thead className="sticky top-0 z-10 bg-orange-100/90 backdrop-blur dark:bg-orange-950/80">
                <tr className="border-b border-orange-200 dark:border-orange-900/70">
                  {headers.map((header, idx) => (
                    <th
                      key={header}
                      className="border-r border-orange-200 px-1.5 py-1.5 text-center font-semibold whitespace-normal break-words overflow-hidden text-slate-900 last:border-r-0 dark:border-orange-900/70 dark:text-slate-100 sm:px-3 sm:py-2"
                      style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>{renderedRows}</tbody>
            </table>
          </div>
        <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 animate-in fade-in-0 duration-300">
          <p>
            Showing {displayCount} / {matchedRows} rows (loaded: {rows.length})
          </p>
          <div ref={loadMoreRef} className="h-4" aria-hidden="true" />
          {isLoadingMore && <p className="animate-pulse">Loading more rows...</p>}
          {!isLoadingMore && displayCount < rows.length && <p className="animate-pulse">Rendering rows...</p>}
        </div>
        </>
      )}
    </section>
  );
}
