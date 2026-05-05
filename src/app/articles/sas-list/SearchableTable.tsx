"use client";

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";

function buildRsacsRowsApiUrl(params?: URLSearchParams | string): string {
  const RSACS_ROWS_API_BASE = (process.env.NEXT_PUBLIC_RSACS_ROWS_API_BASE || "").trim().replace(/\/+$/, "");
  const queryString = typeof params === "string" ? params : params?.toString() || "";
  const pathWithQuery = queryString ? `/api/rsacs/rows?${queryString}` : "/api/rsacs/rows";
  if (!RSACS_ROWS_API_BASE) {
    return pathWithQuery;
  }
  return `${RSACS_ROWS_API_BASE}${pathWithQuery}`;
}

type RsacsRow = Record<string, string>;
type RsacsApiResponse = {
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

export type RsacsInitialData = {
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

const DISPLAY_INITIAL = 16;
const LOAD_MORE_SIZE = 30;
const API_PAGE_SIZE = 24;
const BACKGROUND_PREFETCH_SIZE = 24;
const BACKGROUND_PRELOAD_SIZE = 24;
// Background preload default: disabled to avoid extra server CPU on Vercel.
const DEFAULT_BACKGROUND_PRELOAD = false;
const LOAD_MORE_THROTTLE_MS = 200;
const MIN_SERVER_SEARCH_CHARS = 4;
const SEARCH_DEBOUNCE_MS = 200;
const inFlightRowRequests = new Map<string, Promise<RsacsApiResponse>>();
const inFlightAbortControllers = new Map<string, AbortController>();
const searchResultsCache = new Map<string, RsacsApiResponse>();

async function fetchRsacsRows(
  query: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
  onSourceDetected?: (source: 'cloudflare' | 'fallback') => void
): Promise<RsacsApiResponse> {
  const requestKey = `${query}::${offset}::${limit}`;
  
  // Check cache first for search queries (offset=0)
  if (query && offset === 0 && searchResultsCache.has(requestKey)) {
    return searchResultsCache.get(requestKey)!;
  }

  const existing = inFlightRowRequests.get(requestKey);
  if (existing && !signal) {
    return existing;
  }

  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });

  if (query) {
    params.set("q", query);
  }

  const requestPromise = (async () => {
    const cacheMode: RequestCache = query ? "no-store" : "force-cache";
    const primaryUrl = buildRsacsRowsApiUrl(params);
    
    try {
      const response = await fetch(primaryUrl, {
        cache: cacheMode,
        headers: { Accept: "application/json" },
        signal,
      });

      if (!response.ok) {
        throw new Error("Failed to load RSACS rows.");
      }

      const data = (await response.json()) as RsacsApiResponse;
      
      // Cache search results
      if (query && offset === 0) {
        searchResultsCache.set(requestKey, data);
      }
      
      onSourceDetected?.('cloudflare');
      return data;
    } catch (primaryError) {
      // Fallback to local Vercel API if Cloudflare Worker fails
      const fallbackUrl = `/api/rsacs/rows?${params}`;
      try {
        const fallbackResponse = await fetch(fallbackUrl, {
          cache: cacheMode,
          headers: { Accept: "application/json" },
          signal,
        });

        if (!fallbackResponse.ok) {
          throw new Error("Fallback API also failed.");
        }

        const data = (await fallbackResponse.json()) as RsacsApiResponse;
        
        // Cache search results
        if (query && offset === 0) {
          searchResultsCache.set(requestKey, data);
        }
        
        onSourceDetected?.('fallback');
        return data;
      } catch {
        // Both primary and fallback failed, throw the original error
        throw primaryError;
      }
    }
  })().finally(() => {
    inFlightRowRequests.delete(requestKey);
  });

  if (!signal) {
    inFlightRowRequests.set(requestKey, requestPromise);
  }
  return requestPromise;
}

export default function SearchableTable({ initialData }: { initialData?: RsacsInitialData }) {
  const [enableBackgroundPreload, setEnableBackgroundPreload] = useState<boolean>(DEFAULT_BACKGROUND_PRELOAD);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [isAdminStatusChecked, setIsAdminStatusChecked] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'cloudflare' | 'fallback' } | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    let active = true;

    try {
      // background preload stays disabled by default for all users
      setEnableBackgroundPreload(false);
    } catch {
      // ignore
    }

    void (async () => {
      try {
        const res = await fetch("/api/admin/status", { cache: "no-store" });
        if (!res.ok) {
          return;
        }

        const data = (await res.json()) as {
          authenticated?: boolean;
        };

        if (!active) return;
        setIsAdminAuthenticated(Boolean(data.authenticated));
      } finally {
        if (active) {
          setIsAdminStatusChecked(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sheetName, setSheetName] = useState(initialData?.name ?? "RSACS Cadre List");
  const [headers, setHeaders] = useState<string[]>(initialData?.headers ?? []);
  const [allRows, setAllRows] = useState<RsacsRow[]>(initialData?.rows ?? []);
  const [totalRows, setTotalRows] = useState(initialData?.totalRows ?? 0);
  const [counts, setCounts] = useState(initialData?.counts ?? {
    aao1: 0,
    aao2: 0,
    jra: 0,
  });
  const [allCounts, setAllCounts] = useState(initialData?.counts ?? {
    aao1: 0,
    aao2: 0,
    jra: 0,
  });
  const [serverSearchRows, setServerSearchRows] = useState<RsacsRow[] | null>(null);
  const [serverSearchMatchedRows, setServerSearchMatchedRows] = useState(0);
  const [isServerSearchLoading, setIsServerSearchLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(!initialData);
  const [isPreloadingData, setIsPreloadingData] = useState(!initialData);
  const [displayCount, setDisplayCount] = useState(initialData ? Math.min(DISPLAY_INITIAL, initialData.rows.length) : 0);
  const [error, setError] = useState<string | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const lastLoadTimeRef = useRef(0);
  const searchRequestVersionRef = useRef(0);
  const baseFetchOffsetRef = useRef(initialData?.rows.length ?? 0);
  const useServerSearch = searchQuery.length >= MIN_SERVER_SEARCH_CHARS;
  const normalizedSearchInput = searchInput.trim().toLowerCase();

  const showToast = useCallback((source: 'cloudflare' | 'fallback') => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    
    const message = source === 'cloudflare' 
      ? '☁️ Using Cloudflare Worker' 
      : '📍 Using Vercel (Fallback)';
    
    setToast({ message, type: source });
    
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const fetchRsacsRowsWithToast = useCallback((
    query: string,
    offset: number,
    limit: number,
    signal?: AbortSignal
  ) => {
    return fetchRsacsRows(query, offset, limit, signal, showToast);
  }, [showToast]);

  useEffect(() => {
    const normalizedInput = searchInput.trim().toLowerCase();
    const timeoutId = window.setTimeout(() => {
      startTransition(() => {
        setSearchQuery(normalizedInput);
      });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [searchInput]);

  useEffect(() => {
    if (initialData) {
      setSheetName(initialData.name);
      setHeaders(initialData.headers);
      setAllRows(initialData.rows);
      setTotalRows(initialData.totalRows);
      setCounts(initialData.counts);
      setAllCounts(initialData.counts);
      setDisplayCount(Math.min(DISPLAY_INITIAL, initialData.rows.length));
      baseFetchOffsetRef.current = initialData.rows.length;
      setIsInitialLoading(false);
      setError(null);
    }
  }, [initialData]);

  useEffect(() => {
    if (initialData) {
      return;
    }
    let cancelled = false;

    void (async () => {
      try {
        setIsInitialLoading(true);
        setError(null);
        const data = await fetchRsacsRowsWithToast("", 0, API_PAGE_SIZE);
        if (cancelled) {
          return;
        }

        setSheetName(data.name);
        setHeaders(data.headers);
        setAllRows(data.rows);
        setTotalRows(data.totalRows);
        setCounts(data.counts);
        setAllCounts(data.counts);
        setDisplayCount(Math.min(DISPLAY_INITIAL, data.rows.length));
        baseFetchOffsetRef.current = data.rows.length;
      } catch (fetchError) {
        if (!cancelled) {
          const message = fetchError instanceof Error ? fetchError.message : "Failed to load RSACS rows.";
          setError(message);
        }
      } finally {
        if (!cancelled) {
          setIsInitialLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialData]);

  useEffect(() => {
    if (!enableBackgroundPreload || isInitialLoading || allRows.length >= totalRows) {
      setIsPreloadingData(false);
      return;
    }

    // Pause background preloading while user is typing or the page is hidden
    if (normalizedSearchInput.length > 0 || document.visibilityState !== "visible") {
      setIsPreloadingData(false);
      return;
    }

    let cancelled = false;

    void (async () => {
      setIsPreloadingData(true);

      let offset = baseFetchOffsetRef.current;

      while (!cancelled && offset < totalRows) {
        // schedule work during idle time to avoid janking the main thread
          await new Promise((resolve) => {
            type RIC = (callback: () => void, opts?: { timeout?: number }) => number;
            const ric = (window as unknown as { requestIdleCallback?: RIC }).requestIdleCallback;
            if (typeof ric === "function") {
              ric(() => resolve(undefined), { timeout: 200 });
            } else {
              setTimeout(resolve, 200);
            }
          });

        // if user started typing or page hidden, stop preloading
        if (normalizedSearchInput.length > 0 || document.visibilityState !== "visible") {
          break;
        }

        try {
          const data = await fetchRsacsRowsWithToast("", offset, BACKGROUND_PRELOAD_SIZE);
          if (cancelled) {
            return;
          }

          if (data.rows.length === 0) {
            break;
          }

          setAllRows((current) => [...current, ...data.rows]);
          baseFetchOffsetRef.current = offset + data.rows.length;
          offset += data.rows.length;
        } catch {
          break;
        }
      }

      if (!cancelled) {
        setIsPreloadingData(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [allRows.length, isInitialLoading, totalRows, normalizedSearchInput, enableBackgroundPreload, fetchRsacsRowsWithToast]);

  // We'll offload building searchables and running local queries to a WebWorker.
  const workerRef = useRef<Worker | null>(null);
  const lastSentCountRef = useRef(0);
  const [localFilteredIndices, setLocalFilteredIndices] = useState<number[]>([]);
  const lastNonEmptyIndicesRef = useRef<number[]>([]);

  useEffect(() => {
    // Create worker from blob
    const workerCode = `
      let headers = [];
      let searchables = [];
      const buildSearchables = (rows) => {
        searchables = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const parts = [];
          for (let h = 0; h < headers.length; h++) {
            const key = headers[h];
            const v = String(row[key] || '').toLowerCase();
            parts.push(v);
          }
          searchables.push(parts.join(' '));
        }
      };

      self.onmessage = (e) => {
        const msg = e.data;
        if (msg?.type === 'init') {
          headers = msg.headers || [];
          buildSearchables(msg.rows || []);
          self.postMessage({ type: 'ready', count: searchables.length });
          return;
        }
        if (msg?.type === 'append') {
          const rows = msg.rows || [];
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const parts = [];
            for (let h = 0; h < headers.length; h++) {
              const key = headers[h];
              const v = (row[key] || '').toLowerCase();
              parts.push(v);
            }
            searchables.push(parts.join(' '));
          }
          self.postMessage({ type: 'appended', added: rows.length, count: searchables.length });
          return;
        }
        if (msg?.type === 'query') {
          const q = (msg.q || '').trim().toLowerCase();
          if (!q) {
            // return all indices
            const indices = Array.from({ length: searchables.length }, (_, i) => i);
            self.postMessage({ type: 'result', q, indices, count: indices.length });
            return;
          }
          const tokens = q.split(/\s+/).filter(Boolean);
          const indices = [];
          for (let i = 0; i < searchables.length; i++) {
            const s = searchables[i];
            let ok = true;
            for (let t = 0; t < tokens.length; t++) {
              if (!s.includes(tokens[t])) {
                ok = false;
                break;
              }
            }
            if (ok) indices.push(i);
          }
          self.postMessage({ type: 'result', q, indices, count: indices.length });
          return;
        }
        if (msg?.type === 'reset') {
          headers = msg.headers || [];
          buildSearchables(msg.rows || []);
          self.postMessage({ type: 'reset:done', count: searchables.length });
          return;
        }
      };
    `;

    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    workerRef.current = worker;

    worker.onmessage = (ev) => {
      const msg = ev.data;
        if (msg?.type === 'result') {
        const indices = msg.indices || [];
        setLocalFilteredIndices(indices);
        if (indices.length > 0) {
          lastNonEmptyIndicesRef.current = indices;
        }
      }
      // ignore appended/reset acknowledgements
      if (msg?.type === 'appended' || msg?.type === 'reset:done' || msg?.type === 'ready') {
        // noop for now
      }
    };

    // initialize headers and rows so searches work immediately
    worker.postMessage({ type: 'init', headers, rows: allRows });

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rebuild the worker index when headers change.
  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;
    worker.postMessage({ type: 'reset', headers, rows: allRows });
    lastSentCountRef.current = allRows.length;
  }, [allRows, headers]);

  // Send new rows to worker when allRows grows.
  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;
    const last = lastSentCountRef.current;
    if (allRows.length > last) {
      const newRows = allRows.slice(last);
      worker.postMessage({ type: 'append', rows: newRows });
      lastSentCountRef.current = allRows.length;
    }
  }, [allRows]);

  useEffect(() => {
    const requestVersion = ++searchRequestVersionRef.current;
    const controller = new AbortController();
    inFlightAbortControllers.set('search', controller);

    if (!searchQuery || !useServerSearch) {
      setServerSearchRows(null);
      setServerSearchMatchedRows(0);
      setIsServerSearchLoading(false);
      setCounts(allCounts);
      setDisplayCount((current) => Math.min(Math.max(current, DISPLAY_INITIAL), allRows.length));
      controller.abort();
      return;
    }

    setIsServerSearchLoading(true);
    setDisplayCount(DISPLAY_INITIAL);

    void (async () => {
      try {
        const data = await fetchRsacsRowsWithToast(searchQuery, 0, BACKGROUND_PREFETCH_SIZE, controller.signal);
        if (requestVersion !== searchRequestVersionRef.current) {
          return;
        }

        setServerSearchRows(data.rows);
        setServerSearchMatchedRows(data.matchedRows);
        setCounts(data.counts);
        setDisplayCount(Math.min(DISPLAY_INITIAL, data.rows.length));
      } catch (error) {
        if (requestVersion !== searchRequestVersionRef.current || error instanceof DOMException) {
          return;
        }

        setServerSearchRows([]);
        setServerSearchMatchedRows(0);
      } finally {
        if (requestVersion === searchRequestVersionRef.current) {
          setIsServerSearchLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
      inFlightAbortControllers.delete('search');
    };
  }, [allCounts, allRows.length, searchQuery, useServerSearch, fetchRsacsRowsWithToast]);

  const isServerSearchMode = searchQuery !== "" && useServerSearch;

  // Ask worker to run queries for local filtering. Keep indices in `localFilteredIndices`.
  useEffect(() => {
    const worker = workerRef.current;

    if (isServerSearchMode) {
      // server mode: clear local indices
      setLocalFilteredIndices([]);
      return;
    }

    if (!normalizedSearchInput) {
      // show all indices
      setLocalFilteredIndices(allRows.map((_, i) => i));
      return;
    }

    if (worker) {
      worker.postMessage({ type: 'query', q: normalizedSearchInput });
      return;
    }

    // fallback: main-thread scan (should rarely run)
    const tokens = normalizedSearchInput.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      setLocalFilteredIndices(allRows.map((_, i) => i));
      return;
    }

    const indices: number[] = [];
    for (let i = 0; i < allRows.length; i++) {
      const row = allRows[i];
      const searchable = headers.map((h) => (row[h] || '').toLowerCase()).join(' ');
      let ok = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!searchable.includes(tokens[t])) {
          ok = false;
          break;
        }
      }
      if (ok) indices.push(i);
    }
    setLocalFilteredIndices(indices);
  }, [normalizedSearchInput, isServerSearchMode, allRows, headers]);

  // Always show local results immediately; overlay with server results when ready.
  // While the local worker is searching, keep showing the last non-empty result set
  // to avoid flashing "0 results" between keystrokes.
  const localRows = localFilteredIndices.map((i) => allRows[i]).filter(Boolean);
  // If worker returns empty for a non-empty query, prefer the last non-empty result
  // to avoid flashing "0 results" between keystrokes.
  const hasFallback = lastNonEmptyIndicesRef.current.length > 0 && normalizedSearchInput.length > 0;
  const displayLocalRows = (localRows.length === 0 && hasFallback) ? lastNonEmptyIndicesRef.current.map((i) => allRows[i]).filter(Boolean) : localRows;

  const rows = isServerSearchMode && serverSearchRows ? serverSearchRows : displayLocalRows;
  const matchedRows = isServerSearchMode && serverSearchRows ? serverSearchMatchedRows : (displayLocalRows.length === 0 && hasFallback ? lastNonEmptyIndicesRef.current.length : localFilteredIndices.length);

  const visibleHeaders = useMemo(() => headers, [headers]);

  const displayRows = rows;

  const columnWidths = useMemo(() => {
    const widthByHeader: Record<string, { percentage: number; minWidth: number }> = {
      sno: { percentage: 1, minWidth: 1 },
      name: { percentage: 12, minWidth: 70 },
      post: { percentage: 1, minWidth: 42 },
      linkno: { percentage: 1, minWidth: 1 },
      dob: { percentage: 1, minWidth: 1 },
      presentposting: { percentage: 20, minWidth: 150 },
      joiningatpresentposting: { percentage: 1, minWidth: 1 },
      mobile: { percentage: 1, minWidth: 1 },
    };

    return visibleHeaders.map((header) => {
      const normalizedHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      const explicitWidth = widthByHeader[normalizedHeader];
      if (explicitWidth) return explicitWidth;

      return { percentage: 1, minWidth: 1 };
    });
  }, [visibleHeaders]);

  const loadMoreRows = useCallback(() => {
    if (isInitialLoading || isServerSearchLoading || isLoadingMore) {
      return;
    }

    const now = Date.now();
    if (now - lastLoadTimeRef.current < LOAD_MORE_THROTTLE_MS) {
      return;
    }
    lastLoadTimeRef.current = now;

    if (displayCount < rows.length) {
      setDisplayCount((current) => Math.min(current + LOAD_MORE_SIZE, rows.length));
      return;
    }

    if (isServerSearchMode && rows.length < matchedRows) {
      setIsServerSearchLoading(true);

      void (async () => {
        try {
          const data = await fetchRsacsRowsWithToast(searchQuery, rows.length, BACKGROUND_PREFETCH_SIZE);
          setServerSearchRows((current) => [...(current ?? []), ...data.rows]);
          setServerSearchMatchedRows(data.matchedRows);
          setCounts(data.counts);
          setDisplayCount((current) => current + Math.min(LOAD_MORE_SIZE, data.rows.length));
        } catch {
          // noop
        } finally {
          setIsServerSearchLoading(false);
        }
      })();
      return;
    }

    if (!isServerSearchMode && rows.length < totalRows) {
      setIsLoadingMore(true);

      void (async () => {
        try {
          const fetchOffset = baseFetchOffsetRef.current;
          if (fetchOffset >= totalRows) {
            return;
          }

          const data = await fetchRsacsRowsWithToast("", fetchOffset, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) {
            return;
          }

          setAllRows((current) => [...current, ...data.rows]);
          setTotalRows(data.totalRows);
          setCounts(data.counts);
          setAllCounts(data.counts);
          baseFetchOffsetRef.current = fetchOffset + data.rows.length;
          setDisplayCount((current) => current + Math.min(LOAD_MORE_SIZE, data.rows.length));
        } catch {
          // noop
        } finally {
          setIsLoadingMore(false);
        }
      })();
    }
  }, [displayCount, isInitialLoading, isLoadingMore, isServerSearchLoading, isServerSearchMode, matchedRows, rows.length, searchQuery, totalRows, fetchRsacsRowsWithToast]);

  useEffect(() => {
    if (displayCount <= DISPLAY_INITIAL) {
      return;
    }

    const remainingBufferedRows = rows.length - displayCount;
    const shouldWarmBuffer = remainingBufferedRows <= LOAD_MORE_SIZE * 2;

    if (!shouldWarmBuffer || isInitialLoading || isServerSearchLoading || isLoadingMore) {
      return;
    }

    if (isServerSearchMode && rows.length < matchedRows) {
      setIsServerSearchLoading(true);

      void (async () => {
        try {
          const data = await fetchRsacsRowsWithToast(searchQuery, rows.length, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) {
            return;
          }

          setServerSearchRows((current) => [...(current ?? []), ...data.rows]);
          setServerSearchMatchedRows(data.matchedRows);
          setCounts(data.counts);
        } catch {
          // noop
        } finally {
          setIsServerSearchLoading(false);
        }
      })();

      return;
    }

    if (!isServerSearchMode && rows.length < totalRows) {
      const fetchOffset = baseFetchOffsetRef.current;
      if (fetchOffset >= totalRows) {
        return;
      }

      setIsLoadingMore(true);

      void (async () => {
        try {
          const data = await fetchRsacsRowsWithToast("", fetchOffset, BACKGROUND_PREFETCH_SIZE);
          if (data.rows.length === 0) {
            return;
          }

          setAllRows((current) => [...current, ...data.rows]);
          setTotalRows(data.totalRows);
          setCounts(data.counts);
          setAllCounts(data.counts);
          baseFetchOffsetRef.current = fetchOffset + data.rows.length;
        } catch {
          // noop
        } finally {
          setIsLoadingMore(false);
        }
      })();
    }
  }, [displayCount, isInitialLoading, isLoadingMore, isServerSearchLoading, isServerSearchMode, matchedRows, rows.length, searchQuery, totalRows, fetchRsacsRowsWithToast]);

  useEffect(() => {
    const hasMoreToDisplay = displayCount < rows.length;
    const hasMoreToFetch = isServerSearchMode ? rows.length < matchedRows : rows.length < totalRows;

    if (isInitialLoading || isServerSearchLoading || isLoadingMore || !loadMoreRef.current || (!hasMoreToDisplay && !hasMoreToFetch)) {
      return;
    }

    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadMoreRows();
        }
      },
      {
        root: null,
        rootMargin: "400px 0px",
        threshold: 0,
      }
    );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [displayCount, isInitialLoading, isLoadingMore, isServerSearchLoading, isServerSearchMode, loadMoreRows, matchedRows, rows.length, totalRows]);

  useEffect(() => {
    const hasMoreToDisplay = displayCount < rows.length;
    const hasMoreToFetch = isServerSearchMode ? rows.length < matchedRows : rows.length < totalRows;

    if (isInitialLoading || isServerSearchLoading || isLoadingMore || (!hasMoreToDisplay && !hasMoreToFetch)) {
      return;
    }

    const maybeLoadMore = () => {
      const threshold = 2200;
      const distanceFromBottom = document.documentElement.scrollHeight - (window.innerHeight + window.scrollY);
      if (distanceFromBottom <= threshold) {
        loadMoreRows();
      }
    };

    window.addEventListener("scroll", maybeLoadMore, { passive: true });
    window.addEventListener("resize", maybeLoadMore);

    return () => {
      window.removeEventListener("scroll", maybeLoadMore);
      window.removeEventListener("resize", maybeLoadMore);
    };
  }, [displayCount, isInitialLoading, isLoadingMore, isServerSearchLoading, isServerSearchMode, loadMoreRows, matchedRows, rows.length, totalRows]);

  const resultText = searchQuery ? `${matchedRows} / ${totalRows} results` : `${totalRows} rows`;

  const visibleRows = displayRows.slice(0, displayCount);

  const renderedRows = useMemo(
    () =>
      visibleRows.map((row, rowIndex) => (
        <tr
          key={`${rowIndex}-${row.sno ?? rowIndex}`}
          className="border-b border-orange-100 transition-colors duration-150 last:border-b-0 hover:bg-orange-50/60 dark:border-orange-900/60 dark:hover:bg-orange-950/30"
        >
          {visibleHeaders.map((header, idx) => {
            const normalizedHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
            const raw = row[header] ?? "-";
            const displayValue: string | number = raw;

            return (
              <td
                key={`${rowIndex}-${header}`}
                className="border-r border-orange-100 px-1.5 py-1 align-top overflow-hidden text-slate-900 last:border-r-0 dark:border-orange-900/60 dark:text-slate-100 sm:px-3 sm:py-1.5"
                style={{ minWidth: `${columnWidths[idx]?.minWidth}px`, width: `${columnWidths[idx]?.percentage}%` }}
              >
                {normalizedHeader === "post" ? (
                  <span className="whitespace-nowrap">{displayValue as string}</span>
                ) : (
                  (displayValue as string)
                )}
              </td>
            );
          })}
        </tr>
      )),
    [columnWidths, visibleHeaders, visibleRows]
  );

  return (
    <section className="not-prose mx-1 rounded-lg border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 px-1 py-3 shadow-lg shadow-orange-100 dark:border-orange-900/70 dark:from-orange-950 dark:via-slate-950 dark:to-amber-950 dark:shadow-black/30">
      {toast && (
        <div className="mb-3 animate-pulse rounded-lg border-l-4 border-blue-500 bg-blue-50 p-3 text-sm text-blue-700 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-300">
          {toast.message}
        </div>
      )}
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
          onChange={(event) => {
            const nextValue = event.target.value;
            setSearchInput(nextValue);
          }}
          className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-500 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-orange-900/70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-400 sm:px-4 sm:py-2.5 sm:text-base max-[1024px]:landscape:text-sm"
        />
        {isAdminStatusChecked && isAdminAuthenticated ? (
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={enableBackgroundPreload}
                onChange={(e) => setEnableBackgroundPreload(e.target.checked)}
                className="mr-2 h-4 w-4"
              />
              <span>Background preload</span>
            </label>
            <p className="text-xs text-slate-500">(disabled by default on Vercel)</p>
          </div>
        ) : null}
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
        {isPreloadingData ? (
          <p className="text-[11px] font-medium text-orange-700 dark:text-orange-300">
            Loading more rows in the background for faster search...
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : isInitialLoading ? (
        <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
          <table className="w-full border-collapse text-[11px] sm:text-sm" style={{ tableLayout: "auto" }}>
            <thead className="sticky top-0 z-10 bg-orange-100/90 backdrop-blur dark:bg-orange-950/80">
              <tr className="border-b border-orange-200 dark:border-orange-900/70">
                <th className="px-3 py-2 text-left font-semibold text-slate-700 dark:text-slate-200">Name</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700 dark:text-slate-200">Post</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700 dark:text-slate-200">Present Posting</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 8 }).map((_, idx) => (
                <tr key={idx} className="border-b border-orange-100 dark:border-orange-900/60">
                  <td className="px-3 py-2">
                    <div className="h-3 w-32 animate-pulse rounded bg-orange-100 dark:bg-orange-900/50" />
                  </td>
                  <td className="px-3 py-2">
                    <div className="h-3 w-20 animate-pulse rounded bg-orange-100 dark:bg-orange-900/50" />
                  </td>
                  <td className="px-3 py-2">
                    <div className="h-3 w-40 animate-pulse rounded bg-orange-100 dark:bg-orange-900/50" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : headers.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No sheets found in the RSACS Excel files.
        </p>
      ) : rows.length === 0 && searchInput.trim() === "" ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          No results found for &quot;{searchInput}&quot;
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-orange-200 bg-white shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
            <table className="w-full border-collapse text-[11px] max-[1024px]:landscape:text-[11px] sm:text-sm" style={{ tableLayout: "auto" }}>
              <thead className="sticky top-0 z-10 bg-orange-100/90 backdrop-blur dark:bg-orange-950/80">
                <tr className="border-b border-orange-200 dark:border-orange-900/70">
                  {visibleHeaders.map((header, idx) => (
                    <th
                      key={header}
                      className="border-r border-orange-200 px-1.5 py-1.5 text-center font-semibold overflow-hidden whitespace-normal break-words text-slate-900 last:border-r-0 dark:border-orange-900/70 dark:text-slate-100 sm:px-3 sm:py-2"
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
              Showing {displayCount} / {matchedRows} rows
            </p>
            <div ref={loadMoreRef} className="h-4" aria-hidden="true" />
            {(displayCount < rows.length || (isServerSearchMode ? rows.length < matchedRows : rows.length < totalRows)) && (
              <p className="animate-pulse">Loading more rows...</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
