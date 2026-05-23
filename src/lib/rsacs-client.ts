// Client-safe helpers for RSACS UI: URL builder + lightweight in-memory cache
import type { RsacsInitialData } from "./rsacs-data";

export function buildRsacsRowsApiUrl(params?: URLSearchParams | string): string {
  const RSACS_ROWS_API_BASE = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/g, "");
  const queryString = typeof params === "string" ? params : params?.toString() || "";
  const pathWithQuery = queryString ? `/api/rsacs/rows?${queryString}` : "/api/rsacs/rows";
  if (!RSACS_ROWS_API_BASE) {
    return pathWithQuery;
  }
  return `${RSACS_ROWS_API_BASE}${pathWithQuery}`;
}

let clientCache: RsacsInitialData | null = null;

export function setRsacsClientCache(data: RsacsInitialData) {
  clientCache = data;
  if (typeof window !== "undefined") {
    try {
      (window as any).__RSACS_INITIAL_DATA = data;
    } catch {}
  }
}

export function getRsacsClientCache(): RsacsInitialData | null {
  if (typeof window !== "undefined") {
    try {
      return (window as any).__RSACS_INITIAL_DATA ?? clientCache;
    } catch {
      return clientCache;
    }
  }
  return clientCache;
}

export function hasRsacsClientCache(): boolean {
  return getRsacsClientCache() !== null;
}
