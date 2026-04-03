import { NextResponse } from "next/server";
import { applyAcceptedEditsToRows, readAcceptedEditsList } from "@/lib/accepted-edits-store";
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

export async function GET(req: Request) {
  const url = new URL(req.url);
  const query = (url.searchParams.get("q") || "").trim().toLowerCase();
  const allRowsRequested = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  const requestedLimit = Math.max(1, Number.parseInt(url.searchParams.get("limit") || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT);
  const limit = allRowsRequested ? Number.MAX_SAFE_INTEGER : Math.min(MAX_LIMIT, requestedLimit);

  const [mergedSheet, acceptedEdits] = await Promise.all([
    readMergedRsacsData(),
    readAcceptedEditsList(),
  ]);
  const rows = applyAcceptedEditsToRows(mergedSheet.rows, acceptedEdits);
  const headers = mergedSheet.headers;
  const searchTokens = query ? query.split(/\s+/).filter(Boolean) : [];
  const postHeader = headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post") ?? null;
  const counts: RsacsCounts = { aao1: 0, aao2: 0, jra: 0 };
  const pageRows: Record<string, string>[] = [];
  let matchedRows = 0;
  const pageEnd = offset + limit;

  for (const row of rows) {
    const searchable = searchTokens.length > 0 ? buildSearchableRow(row, headers) : "";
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

  const response: RsacsRowsResponse = {
    name: mergedSheet.name,
    headers,
    rows: pageRows,
    totalRows: rows.length,
    matchedRows,
    counts,
  };

  return NextResponse.json(response, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}
