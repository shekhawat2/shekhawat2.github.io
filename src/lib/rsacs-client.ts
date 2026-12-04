// Client-safe helpers for RSACS UI: URL builder + lightweight in-memory cache
import type { RsacsInitialData } from "./rsacs-data";

export type RsacsClientCacheData = RsacsInitialData & {
  isPartial: boolean;
  version?: string;
};

type RsacsWindow = Window & {
  __RSACS_INITIAL_DATA?: RsacsClientCacheData;
};

function getRsacsWindow(): RsacsWindow | null {
  if (typeof window === "undefined") {
    return null;
  }

  return window as RsacsWindow;
}

export function buildRsacsWorkerApiUrl(pathname: string, params?: URLSearchParams | string): string {
  const RSACS_ROWS_API_BASE = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/g, "");
  const queryString = typeof params === "string" ? params : params?.toString() || "";
  const pathWithQuery = queryString ? `${pathname}?${queryString}` : pathname;
  if (!RSACS_ROWS_API_BASE) {
    return pathWithQuery;
  }
  return `${RSACS_ROWS_API_BASE}${pathWithQuery}`;
}

export function buildRsacsRowsApiUrl(params?: URLSearchParams | string): string {
  return buildRsacsWorkerApiUrl("/api/rsacs/rows", params);
}

export async function fetchRsacsAllRows(signal?: AbortSignal, options?: { force?: boolean }): Promise<RsacsClientCacheData> {
  const primaryUrl = buildRsacsRowsApiUrl("all=1");
  const cacheMode: RequestCache = options?.force ? "no-store" : "force-cache";
  const response = await fetch(primaryUrl, {
    cache: cacheMode,
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new Error("Failed to load RSACS data.");
  }

  const data = (await response.json()) as {
    name: string;
    headers: string[];
    rows: Record<string, string>[];
    totalRows: number;
    matchedRows: number;
    counts: RsacsInitialData["counts"];
    version?: string;
  };

  // Track data version and populate client cache so other components can reuse it.
  if (typeof window !== "undefined") {
    try {
      const STORAGE_KEY_VERSION = "rsacs_data_version";
      const currentVersion = response.headers.get("X-Data-Version") || (data as { version?: string })?.version;
      const previousVersion = localStorage.getItem(STORAGE_KEY_VERSION);
      if (previousVersion && currentVersion && previousVersion !== currentVersion) {
        // Clear any existing client-side caches to avoid stale data
        try {
          const rsacsWindow = getRsacsWindow();
          if (rsacsWindow) {
            try { rsacsWindow.__RSACS_INITIAL_DATA = undefined; } catch {}
          }
        } catch {}
      }
      if (currentVersion) {
        localStorage.setItem(STORAGE_KEY_VERSION, String(currentVersion));
      }
    } catch {}
  }

  const result: RsacsClientCacheData = {
    name: data.name,
    headers: data.headers,
    rows: data.rows,
    totalRows: data.totalRows,
    matchedRows: data.matchedRows,
    isPartial: false,
    counts: data.counts,
    version: response.headers.get("X-Data-Version") || data.version,
  };

  try {
    setRsacsClientCache(result);
  } catch {}

  return result;
}

let clientCache: RsacsClientCacheData | null = null;
const clientCacheListeners = new Set<() => void>();

export function subscribeToRsacsClientCache(listener: () => void) {
  clientCacheListeners.add(listener);
  return () => {
    clientCacheListeners.delete(listener);
  };
}

export function setRsacsClientCache(data: RsacsClientCacheData) {
  clientCache = data;
  const rsacsWindow = getRsacsWindow();
  if (rsacsWindow) {
    try {
      rsacsWindow.__RSACS_INITIAL_DATA = data;
    } catch {}
  }
  clientCacheListeners.forEach((listener) => listener());
}

export function getRsacsClientCache(): RsacsClientCacheData | null {
  const rsacsWindow = getRsacsWindow();
  if (rsacsWindow) {
    try {
      return rsacsWindow.__RSACS_INITIAL_DATA ?? clientCache;
    } catch {
      return clientCache;
    }
  }
  return clientCache;
}

export function hasRsacsClientCache(): boolean {
  return getRsacsClientCache() !== null;
}
