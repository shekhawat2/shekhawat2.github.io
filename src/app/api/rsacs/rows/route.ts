import { NextResponse } from "next/server";
import { applyAcceptedEditsToRows, readPublishedAcceptedEditsList } from "@/lib/accepted-edits-store";
import { readMergedRsacsData } from "@/lib/rsacs-data";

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

type CachedEditedRows = {
  signature: string;
  rows: Record<string, string>[];
  searchableRows: string[];
};

const routeResponseCache = new Map<string, CachedRowsResponse>();
const editedRowsCache = new Map<string, CachedEditedRows>();
const ALL_ROWS_RESPONSE_TTL_MS = process.env.NODE_ENV === "development" ? 8_000 : 30_000;
const PARTIAL_ROWS_RESPONSE_TTL_MS = process.env.NODE_ENV === "development" ? 5_000 : 15_000;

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

function buildSearchableRow(row: Record<string, string>, headers: string[]): string {
  return headers.map((header) => (row[header] || "").toLowerCase()).join(" ");
}

function getAcceptedEditsSignature(acceptedEdits: Awaited<ReturnType<typeof readPublishedAcceptedEditsList>>): string {
  if (acceptedEdits.length === 0) {
    return "none";
  }

  return acceptedEdits
    .map((edit) => `${edit.id}:${edit.acceptedAt}:${edit.serialNumber}:${edit.selectedRowKey}`)
    .join("|");
}

function getEditedRowsBundle(
  mergedRows: Record<string, string>[],
  headers: string[],
  acceptedEdits: Awaited<ReturnType<typeof readPublishedAcceptedEditsList>>,
  signature: string
): { rows: Record<string, string>[]; searchableRows: string[] } {
  if (acceptedEdits.length === 0) {
    return {
      rows: mergedRows,
      searchableRows: [],
    };
  }

  const cached = editedRowsCache.get(signature);
  if (cached) {
    return cached;
  }

  const rows = applyAcceptedEditsToRows(mergedRows, acceptedEdits);
  const searchableRows = rows.map((row) => buildSearchableRow(row, headers));
  const payload = { rows, searchableRows };

  editedRowsCache.set(signature, {
    signature,
    ...payload,
  });

  return payload;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const query = (url.searchParams.get("q") || "").trim().toLowerCase();
  const allRowsRequested = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  const requestedLimit = Math.max(1, Number.parseInt(url.searchParams.get("limit") || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT);
  const limit = allRowsRequested ? Number.MAX_SAFE_INTEGER : Math.min(MAX_LIMIT, requestedLimit);

  const [mergedSheet, acceptedEdits] = await Promise.all([
    readMergedRsacsData(),
    readPublishedAcceptedEditsList(),
  ]);
  const acceptedEditsSignature = getAcceptedEditsSignature(acceptedEdits);
  const cacheKey = `${acceptedEditsSignature}|q=${query}|offset=${offset}|limit=${limit}|all=${allRowsRequested ? 1 : 0}`;
  const now = Date.now();
  const cached = routeResponseCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    const cachedHeaders: Record<string, string> = allRowsRequested
      ? {
          // Keep all-rows payloads cacheable for a short window to speed repeated loads.
          "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
        }
      : {
          // Short cache for fast SAS-list browsing while keeping data reasonably fresh.
          "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
        };

    return NextResponse.json(cached.payload, {
      headers: cachedHeaders,
    });
  }

  const { rows, searchableRows } = getEditedRowsBundle(
    mergedSheet.rows,
    mergedSheet.headers,
    acceptedEdits,
    acceptedEditsSignature
  );
  const headers = mergedSheet.headers;
  const searchTokens = query ? query.split(/\s+/).filter(Boolean) : [];
  const postHeader = headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post") ?? null;
  const pageRows: Record<string, string>[] = [];
  let matchedRows = 0;
  const pageEnd = offset + limit;

  if (acceptedEdits.length === 0 && searchTokens.length === 0) {
    const fastResponse: RsacsRowsResponse = {
      name: mergedSheet.name,
      headers,
      rows: rows.slice(offset, offset + limit),
      totalRows: rows.length,
      matchedRows: rows.length,
      counts: mergedSheet.counts,
    };

    const fastHeaders: Record<string, string> = allRowsRequested
      ? {
          "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
        }
      : {
          "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
        };

    const ttl = allRowsRequested ? ALL_ROWS_RESPONSE_TTL_MS : PARTIAL_ROWS_RESPONSE_TTL_MS;
    routeResponseCache.set(cacheKey, {
      expiresAt: now + ttl,
      payload: fastResponse,
    });

    return NextResponse.json(fastResponse, {
      headers: fastHeaders,
    });
  }

  const counts: RsacsCounts = acceptedEdits.length === 0 ? { ...mergedSheet.counts } : { aao1: 0, aao2: 0, jra: 0 };
  if (acceptedEdits.length === 0 && searchTokens.length > 0) {
    for (let index = 0; index < rows.length; index += 1) {
      const searchable = mergedSheet.searchableRows[index] ?? "";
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

      if (matchedRows >= offset && matchedRows < pageEnd) {
        pageRows.push(rows[index]);
      }

      matchedRows += 1;
    }
  } else {
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const searchable = searchTokens.length > 0 ? searchableRows[index] ?? buildSearchableRow(row, headers) : "";
      const isMatch =
        searchTokens.length === 0
          ? true
          : searchTokens.every((token) => searchable.includes(token));

      if (!isMatch) {
        continue;
      }

      if (postHeader) {
        const postValue = normalizePostValue(row[postHeader] || "");
        const key = getCountKey(postValue);
        if (key) {
          counts[key] += 1;
        }
      }

      if (matchedRows >= offset && matchedRows < pageEnd) {
        pageRows.push(row);
      }

      matchedRows += 1;
    }
  }

  const response: RsacsRowsResponse = {
    name: mergedSheet.name,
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
        // Keep all-rows payloads cacheable for a short window to speed repeated loads.
        "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
      }
    : {
        // Short cache for fast SAS-list browsing while keeping data reasonably fresh.
        "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
      };

  return NextResponse.json(response, {
    headers: cacheHeaders,
  });
}
