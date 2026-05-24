// Client-safe helpers for RSACS UI: URL builder + lightweight in-memory cache
import type { RsacsInitialData } from "./rsacs-data";

export type RsacsClientCacheData = RsacsInitialData & {
  isPartial: boolean;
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

export async function fetchRsacsAllRows(signal?: AbortSignal): Promise<RsacsClientCacheData> {
  const primaryUrl = buildRsacsRowsApiUrl("all=1");
  const response = await fetch(primaryUrl, {
    cache: "force-cache",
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
  };

  return {
    name: data.name,
    headers: data.headers,
    rows: data.rows,
    totalRows: data.totalRows,
    matchedRows: data.matchedRows,
    isPartial: false,
    counts: data.counts,
  };
}

let clientCache: RsacsClientCacheData | null = null;

export function setRsacsClientCache(data: RsacsClientCacheData) {
  clientCache = data;
  const rsacsWindow = getRsacsWindow();
  if (rsacsWindow) {
    try {
      rsacsWindow.__RSACS_INITIAL_DATA = data;
    } catch {}
  }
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
