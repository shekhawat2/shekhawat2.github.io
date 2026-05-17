import { NextResponse } from "next/server";
import { readAcceptedRsacsSnapshot } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
// Cache responses with revalidation tag for on-demand invalidation
// No automatic revalidation - only when data actually changes

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

type RsacsCounts = {
  aao1: number;
  aao2: number;
  jra: number;
};

type RsacsRowsResponse = {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
  matchedRows: number;
  counts: RsacsCounts;
};

type CachedRowsResponse = {
  expiresAt: number;
  payload: RsacsRowsResponse;
};

const routeResponseCache = new Map<string, CachedRowsResponse>();
const searchResultsCache = new Map<string, { indices: number[]; matchedRows: number; counts: RsacsCounts }>();
const ALL_ROWS_RESPONSE_TTL_MS = process.env.NODE_ENV === "development" ? 8_000 : 30_000;
const PARTIAL_ROWS_RESPONSE_TTL_MS = process.env.NODE_ENV === "development" ? 5_000 : 15_000;
let lastSnapshotCacheKey = "";

async function getSearchResultsCache(query: string): Promise<{ indices: number[]; matchedRows: number; counts: RsacsCounts } | null> {
  const inProcessCached = searchResultsCache.get(query);
  if (inProcessCached) {
    return inProcessCached;
  }

  return null;
}

async function setSearchResultsCache(query: string, result: { indices: number[]; matchedRows: number; counts: RsacsCounts }): Promise<void> {
  searchResultsCache.set(query, result);
}

function normalizePostValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function getCountKey(postValue: string): keyof RsacsCounts | null {
  if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(postValue)) {
    return "aao1";
  }

  if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(postValue)) {
    return "aao2";
  }

  if (/\bjra\b|junior accountant/.test(postValue)) {
    return "jra";
  }

  return null;
}

export async function GET(req: Request) {
  const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");
  const now = Date.now();
  const snapshot = await readAcceptedRsacsSnapshot();
  const headers = snapshot.headers;
  const rows = snapshot.rows;
  const snapshotCacheKey = `${snapshot.baseVersion}|${snapshot.version}`;

  if (lastSnapshotCacheKey !== snapshotCacheKey) {
    searchResultsCache.clear();
    lastSnapshotCacheKey = snapshotCacheKey;
  }

  if (workerBaseUrl) {
    const url = new URL(req.url);
    const workerUrl = `${workerBaseUrl}/api/rsacs/rows${url.search}`;
    try {
      const workerResponse = await fetch(workerUrl, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      
      if (workerResponse.ok) {
        const data = await workerResponse.json();
        return NextResponse.json(data, {
          headers: {
            "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=60",
            "X-Data-Version": snapshotCacheKey,
          },
        });
      }
    } catch {
      // Fall through to local implementation
    }
  }


  const url = new URL(req.url);
  const rowKeyParam = url.searchParams.get("rowKey");
  if (rowKeyParam !== null) {
    const rowIndex = Number.parseInt(rowKeyParam, 10);

    if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rows.length) {
      return NextResponse.json(
        { error: "Invalid rowKey" },
        {
          status: 400,
          headers: {
            "Cache-Control": "public, max-age=15, s-maxage=60, stale-while-revalidate=60",
            "X-Data-Version": snapshotCacheKey,
          },
        }
      );
    }

    const response: RsacsRowsResponse = {
      name: snapshot.name,
      headers,
      rows: [rows[rowIndex]],
      totalRows: rows.length,
      matchedRows: 1,
      counts: snapshot.counts,
    };

    return NextResponse.json(response, {
      headers: {
        "Cache-Control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600",
        "X-Data-Version": snapshotCacheKey,
      },
    });
  }

  const query = (url.searchParams.get("q") || "").trim().toLowerCase();
  const allRowsRequested = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  const requestedLimit = Math.max(1, Number.parseInt(url.searchParams.get("limit") || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT);
  const limit = allRowsRequested ? Number.MAX_SAFE_INTEGER : Math.min(MAX_LIMIT, requestedLimit);
  const searchTokens = query ? query.split(/\s+/).filter(Boolean) : [];
  const cacheKey = `${snapshotCacheKey}|q=${query}|offset=${offset}|limit=${limit}|all=${allRowsRequested ? 1 : 0}`;
  const cached = routeResponseCache.get(cacheKey);

  if (cached && cached.expiresAt > now) {
    const cachedHeaders: Record<string, string> = allRowsRequested
      ? {
          "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
        }
      : {
          "Cache-Control": "public, max-age=15, s-maxage=60, stale-while-revalidate=60",
        };

    return NextResponse.json(cached.payload, {
      headers: {
        ...cachedHeaders,
        "X-Data-Version": snapshotCacheKey,
      },
    });
  }

  const postHeader = headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post") ?? null;

  if (searchTokens.length === 0) {
    const slicedRows = rows.slice(offset, offset + limit);
    const response: RsacsRowsResponse = {
      name: snapshot.name,
      headers,
      rows: slicedRows,
      totalRows: rows.length,
      matchedRows: rows.length,
      counts: snapshot.counts,
    };

    const ttl = allRowsRequested ? ALL_ROWS_RESPONSE_TTL_MS : PARTIAL_ROWS_RESPONSE_TTL_MS;
    routeResponseCache.set(cacheKey, {
      expiresAt: now + ttl,
      payload: response,
    });

  const cacheHeaders: Record<string, string> = allRowsRequested
    ? {
        "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
      }
    : {
        "Cache-Control": "public, max-age=15, s-maxage=60, stale-while-revalidate=60",
      };

    return NextResponse.json(response, {
      headers: {
        ...cacheHeaders,
        "X-Data-Version": snapshotCacheKey,
      },
    });
  }

  const counts: RsacsCounts = { aao1: 0, aao2: 0, jra: 0 };
  let cachedSearchResults = await getSearchResultsCache(query);

  if (!cachedSearchResults) {
    // For search queries, skip the token index optimization and scan all rows
    // This ensures substring matching works correctly (e.g., "shri" matches "shrimali")
    const indicesToScan = rows.map((_, index) => index);
    const matchedIndices: number[] = [];
    let totalMatched = 0;

    for (const index of indicesToScan) {
      const searchableRow = snapshot.searchableRows[index];
      // searchableRows is an array of strings with all fields joined
      const searchable = String(searchableRow ?? "");
      
      if (!searchTokens.every((token) => searchable.includes(token))) {
        continue;
      }

      if (postHeader) {
        const postValue = normalizePostValue(rows[index][postHeader] || "");
        const key = getCountKey(postValue);
        if (key) {
          counts[key] += 1;
        }
      }

      matchedIndices.push(index);
      totalMatched += 1;
    }

    cachedSearchResults = {
      indices: matchedIndices,
      matchedRows: totalMatched,
      counts,
    };
    await setSearchResultsCache(query, cachedSearchResults);
  } else {
    counts.aao1 = cachedSearchResults.counts.aao1;
    counts.aao2 = cachedSearchResults.counts.aao2;
    counts.jra = cachedSearchResults.counts.jra;
  }

  const matchedRows = cachedSearchResults.matchedRows;
  const pageEnd = offset + limit;
  const pageRows: Record<string, string>[] = [];

  for (let i = offset; i < Math.min(pageEnd, cachedSearchResults.indices.length); i += 1) {
    pageRows.push(rows[cachedSearchResults.indices[i]]);
  }

  const response: RsacsRowsResponse = {
    name: snapshot.name,
    headers,
    rows: pageRows,
    totalRows: rows.length,
    matchedRows,
    counts,
  };

  const ttl = allRowsRequested ? ALL_ROWS_RESPONSE_TTL_MS : PARTIAL_ROWS_RESPONSE_TTL_MS;
  routeResponseCache.set(cacheKey, {
    expiresAt: now + ttl,
    payload: response,
  });

  const cacheHeaders: Record<string, string> = allRowsRequested
    ? {
        "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
      }
    : {
        "Cache-Control": "public, max-age=15, s-maxage=60, stale-while-revalidate=60",
      };

  return NextResponse.json(response, {
    headers: {
      ...cacheHeaders,
        "X-Data-Version": snapshotCacheKey,
    },
  });
}