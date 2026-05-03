import { NextResponse } from "next/server";
import { readPublishedRsacsSnapshot } from "@/lib/accepted-edits-store";
import { kv } from "@vercel/kv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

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
let cachedSnapshot: { snapshot: Awaited<ReturnType<typeof readPublishedRsacsSnapshot>>; loadedAt: number } | null = null;
const SNAPSHOT_CACHE_TTL_MS = 5000;
const SEARCH_RESULTS_CACHE_TTL_SECONDS = 300; // 5 minutes on KV

function isKvConfigured(): boolean {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

async function getSearchResultsCache(query: string): Promise<{ indices: number[]; matchedRows: number; counts: RsacsCounts } | null> {
  // Try in-process cache first
  const inProcessCached = searchResultsCache.get(query);
  if (inProcessCached) {
    return inProcessCached;
  }

  // Try KV if configured
  if (isKvConfigured()) {
    try {
      const cached = await kv.get<{ indices: number[]; matchedRows: number; counts: RsacsCounts }>(`search:${query}`);
      if (cached) {
        // Store in in-process cache for immediate future hits
        searchResultsCache.set(query, cached);
        return cached;
      }
    } catch {
      // Fall through to recompute
    }
  }

  return null;
}

async function setSearchResultsCache(query: string, result: { indices: number[]; matchedRows: number; counts: RsacsCounts }): Promise<void> {
  // Always cache in-process
  searchResultsCache.set(query, result);

  // Also cache in KV if configured
  if (isKvConfigured()) {
    try {
      await kv.setex(`search:${query}`, SEARCH_RESULTS_CACHE_TTL_SECONDS, JSON.stringify(result));
    } catch {
      // Ignore KV write failures
    }
  }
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

function getCandidateRowIndices(searchTokenIndex: Record<string, number[]>, searchTokens: string[]): number[] | null {
  const uniqueTokens = Array.from(new Set(searchTokens.filter(Boolean)));

  if (uniqueTokens.length === 0) {
    return [];
  }

  const buckets = uniqueTokens.map((token) => searchTokenIndex[token]).filter((rows): rows is number[] => Array.isArray(rows));
  if (buckets.length !== uniqueTokens.length) {
    return null;
  }

  buckets.sort((left, right) => left.length - right.length);
  let candidates = new Set(buckets[0]);

  for (let bucketIndex = 1; bucketIndex < buckets.length; bucketIndex += 1) {
    const bucket = new Set(buckets[bucketIndex]);
    candidates = new Set(Array.from(candidates).filter((rowIndex) => bucket.has(rowIndex)));
    if (candidates.size === 0) {
      break;
    }
  }

  return Array.from(candidates).sort((left, right) => left - right);
}

export async function GET(req: Request) {
  const handlerStart = Date.now();
  let snapshotLoadMs = 0;

  const now = Date.now();
  let snapshot: Awaited<ReturnType<typeof readPublishedRsacsSnapshot>>;

  const snapshotStart = Date.now();
  if (cachedSnapshot && now - cachedSnapshot.loadedAt < SNAPSHOT_CACHE_TTL_MS) {
    snapshot = cachedSnapshot.snapshot;
  } else {
    snapshot = await readPublishedRsacsSnapshot();
    if (!cachedSnapshot || cachedSnapshot.snapshot.version !== snapshot.version) {
      searchResultsCache.clear();
    }
    cachedSnapshot = { snapshot, loadedAt: now };
  }
  snapshotLoadMs = Date.now() - snapshotStart;

  const url = new URL(req.url);
  const query = (url.searchParams.get("q") || "").trim().toLowerCase();
  const allRowsRequested = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  const requestedLimit = Math.max(1, Number.parseInt(url.searchParams.get("limit") || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT);
  const limit = allRowsRequested ? Number.MAX_SAFE_INTEGER : Math.min(MAX_LIMIT, requestedLimit);
  const searchTokens = query ? query.split(/\s+/).filter(Boolean) : [];
  const cacheKey = `${snapshot.version}|q=${query}|offset=${offset}|limit=${limit}|all=${allRowsRequested ? 1 : 0}`;
  const cached = routeResponseCache.get(cacheKey);

  if (cached && cached.expiresAt > now) {
    const cachedHeaders: Record<string, string> = allRowsRequested
      ? {
          "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
        }
      : {
          "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
        };

    // Add diagnostic headers for cached responses
    cachedHeaders["X-Cache-Hit"] = "1";
    cachedHeaders["X-Snapshot-Ms"] = String(snapshotLoadMs);
    cachedHeaders["X-Total-Ms"] = String(Date.now() - handlerStart);
    cachedHeaders["X-KV-Configured"] = isKvConfigured() ? "1" : "0";

    return NextResponse.json(cached.payload, {
      headers: cachedHeaders,
    });
  }

  const headers = snapshot.headers;
  const rows = snapshot.rows;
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
          "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
        };

    return NextResponse.json(response, {
      headers: cacheHeaders,
    });
  }

  const counts: RsacsCounts = { aao1: 0, aao2: 0, jra: 0 };
  let searchCacheMs = 0;
  let searchScanMs = 0;

  const searchCacheStart = Date.now();
  let cachedSearchResults = await getSearchResultsCache(query);
  searchCacheMs = Date.now() - searchCacheStart;

  if (!cachedSearchResults) {
    const candidateIndices = getCandidateRowIndices(snapshot.searchTokenIndex, searchTokens);
    const indicesToScan = candidateIndices ?? rows.map((_, index) => index);
    const matchedIndices: number[] = [];
    let totalMatched = 0;

    const scanStart = Date.now();
    for (const index of indicesToScan) {
      const searchable = snapshot.searchableRows[index] ?? "";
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
    searchScanMs = Date.now() - scanStart;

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
        "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
      };

  // Diagnostic headers
  cacheHeaders["X-Cache-Hit"] = "0";
  cacheHeaders["X-Snapshot-Ms"] = String(snapshotLoadMs);
  cacheHeaders["X-SearchCacheMs"] = String(searchCacheMs);
  cacheHeaders["X-SearchScanMs"] = String(searchScanMs);
  cacheHeaders["X-Total-Ms"] = String(Date.now() - handlerStart);
  cacheHeaders["X-KV-Configured"] = isKvConfigured() ? "1" : "0";
  cacheHeaders["X-SearchCache-Present"] = cachedSearchResults ? "1" : "0";

  return NextResponse.json(response, {
    headers: cacheHeaders,
  });
}