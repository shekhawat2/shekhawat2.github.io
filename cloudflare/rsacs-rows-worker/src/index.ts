interface RsacsCounts {
  aao1: number;
  aao2: number;
  jra: number;
}

interface RsacsRow {
  [key: string]: string;
}

interface RsacsSnapshot {
  name: string;
  version: string;
  headers: string[];
  rows: RsacsRow[];
  searchableRows: string[];
  searchTokenIndex: Record<string, number[]>;
  birthdayIndex: Record<string, number[]>;
  counts: RsacsCounts;
}

interface RsacsRowsResponse {
  name: string;
  headers: string[];
  rows: RsacsRow[];
  totalRows: number;
  matchedRows: number;
  counts: RsacsCounts;
}

interface CachedSnapshot {
  snapshot: RsacsSnapshot;
  loadedAt: number;
  signature: string;
}

interface CachedPublishedEdits {
  items: AcceptedEditRecord[];
  loadedAt: number;
}

interface CachedRouteResponse {
  payload: RsacsRowsResponse;
  expiresAt: number;
}

interface CachedSearchResult {
  indices: number[];
  matchedRows: number;
  counts: RsacsCounts;
  expiresAt: number;
}

interface DriveFile {
  id: string;
  name: string;
  webViewLink: string;
  mimeType: string;
}

interface DriveFilesResponse {
  files: DriveFile[];
}

interface CachedDriveFiles {
  files: DriveFile[];
  expiresAt: number;
}

interface BirthdayRow {
  name: string;
  dob: string;
  post: string;
  presentPosting: string;
  linkno: string;
  mobile: string;
}

interface BirthdayResponse {
  date: string;
  count: number;
  birthdays: BirthdayRow[];
}

interface CachedBirthdayResponse {
  payload: BirthdayResponse;
  expiresAt: number;
}

interface Env {
  RSACS_SNAPSHOT_URL: string;
  RSACS_BASE_SNAPSHOT_URL?: string;
  RSACS_PUBLISHED_EDITS_URL?: string;
  RSACS_PUBLISHED_EDITS_FALLBACK_URL?: string;
  RSACS_ACCEPTED_SNAPSHOT_URL?: string;
  BIRTHDAY_REFRESH_URL?: string;
  INTERNAL_REFRESH_SECRET?: string;
  GOOGLE_DRIVE_FOLDER_ID?: string;
  GOOGLE_DRIVE_API_KEY?: string;
  ALLOWED_ORIGIN?: string;
  ALLOWED_METHODS?: string;
  ALLOWED_HEADERS?: string;
  SNAPSHOT_CACHE_TTL_MS?: string;
  SEARCH_CACHE_TTL_MS?: string;
  ALL_ROWS_MAX_AGE?: string;
  PARTIAL_ROWS_MAX_AGE?: string;
  GDRIVE_CACHE_TTL_MS?: string;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const DEFAULT_SNAPSHOT_CACHE_TTL_MS = 30_000;
const DEFAULT_SEARCH_CACHE_TTL_MS = 300_000;
const DEFAULT_ALLOWED_ORIGINS = [
  "https://shekhawat2.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://[::1]:3000",
];

let snapshotCache: CachedSnapshot | null = null;
const routeResponseCache = new Map<string, CachedRouteResponse>();
const searchResultsCache = new Map<string, CachedSearchResult>();
let driveFilesCache: CachedDriveFiles | null = null;
const birthdayResponseCache = new Map<string, CachedBirthdayResponse>();
let publishedEditsCache: CachedPublishedEdits | null = null;

type AcceptedEditRecord = {
  id: string;
  acceptedAt: string;
  selectedRowKey?: string;
  serialNumber: string;
  matchRow: Record<string, string>;
  updatedRow: Record<string, string>;
};

function resetRsacsCaches(): void {
  snapshotCache = null;
  routeResponseCache.clear();
  searchResultsCache.clear();
  birthdayResponseCache.clear();
  publishedEditsCache = null;
}

function toPositiveInt(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
  } catch {
    return false;
  }
}

function resolveAllowedOrigin(requestOrigin: string | null, env: Env): string {
  const configuredOrigins = (env.ALLOWED_ORIGIN || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowedOrigins = configuredOrigins.length > 0 ? configuredOrigins : DEFAULT_ALLOWED_ORIGINS;

  if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
    return requestOrigin;
  }

  if (requestOrigin && isLocalhostOrigin(requestOrigin) && allowedOrigins.some((origin) => isLocalhostOrigin(origin))) {
    return requestOrigin;
  }

  return allowedOrigins[0] || "*";
}

function withCors(headers: Headers, env: Env, requestOrigin: string | null): Headers {
  const allowedOrigin = resolveAllowedOrigin(requestOrigin, env);
  const allowedMethods = (env.ALLOWED_METHODS || "GET,OPTIONS").trim() || "GET,OPTIONS";
  const allowedHeaders = (env.ALLOWED_HEADERS || "Content-Type,Accept").trim() || "Content-Type,Accept";

  headers.set("Access-Control-Allow-Origin", allowedOrigin);
  headers.set("Access-Control-Allow-Methods", allowedMethods);
  headers.set("Access-Control-Allow-Headers", allowedHeaders);
  headers.set("Vary", "Origin");

  return headers;
}

function jsonResponse(data: unknown, status: number, env: Env, requestOrigin: string | null, extraHeaders?: Record<string, string>): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    ...(extraHeaders || {}),
  });

  return new Response(JSON.stringify(data), {
    status,
    headers: withCors(headers, env, requestOrigin),
  });
}

function buildSearchableRow(row: Record<string, string>, headers: string[]): string {
  return headers.map((header) => (row[header] || "").toLowerCase()).join(" ");
}

function findBirthdayHeader(headers: string[]): string | null {
  return (
    headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "dob" || normalized === "dateofbirth" || normalized === "birthdate" || normalized === "birth";
    }) ?? null
  );
}

function getBirthdayBucket(value: string): string | null {
  if (!value) {
    return null;
  }

  const trimmed = String(value).trim();

  let match = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    const month = Number(match[2]);
    const day = Number(match[3]);
    return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isNaN(parsedDate)) {
    return null;
  }

  const date = new Date(parsedDate);
  return `${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function buildSnapshotIndexes(rows: Record<string, string>[], headers: string[]): {
  searchTokenIndex: Record<string, number[]>;
  birthdayIndex: Record<string, number[]>;
} {
  const searchTokenIndex = new Map<string, number[]>();
  const birthdayIndex = new Map<string, number[]>();
  const birthdayHeader = findBirthdayHeader(headers);

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const searchable = buildSearchableRow(rows[rowIndex], headers);
    const tokens = new Set(searchable.split(/\s+/).map((token) => token.trim()).filter(Boolean));

    for (const token of tokens) {
      const current = searchTokenIndex.get(token);
      if (current) {
        current.push(rowIndex);
      } else {
        searchTokenIndex.set(token, [rowIndex]);
      }
    }

    if (birthdayHeader) {
      const bucket = getBirthdayBucket(String(rows[rowIndex][birthdayHeader] ?? ""));
      if (bucket) {
        const current = birthdayIndex.get(bucket);
        if (current) {
          current.push(rowIndex);
        } else {
          birthdayIndex.set(bucket, [rowIndex]);
        }
      }
    }
  }

  return {
    searchTokenIndex: Object.fromEntries(searchTokenIndex),
    birthdayIndex: Object.fromEntries(birthdayIndex),
  };
}

function getPublishedEditsSignature(edits: AcceptedEditRecord[]): string {
  if (edits.length === 0) {
    return "none";
  }

  return edits.map((edit) => `${edit.id}:${edit.acceptedAt}`).join("|");
}

function applyAcceptedEditsToRows(rows: Record<string, string>[], acceptedEdits: AcceptedEditRecord[]): Record<string, string>[] {
  const editedRows = rows.map((row) => ({ ...row }));
  const serialHeader = rows.length > 0 ? rows[0] && Object.keys(rows[0]).find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "sno" || normalized === "serialno" || normalized === "srno";
  }) : null;
  const linkHeader = rows.length > 0 ? Object.keys(rows[0]).find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "linkno" || normalized === "linknumber" || normalized === "link";
  }) : null;

  for (const edit of acceptedEdits) {
    const matchRowEntries = Object.entries(edit.matchRow || {}).map(([key, value]) => [key, String(value ?? "").trim()] as const);

    let index = editedRows.findIndex((row) => matchRowEntries.every(([key, value]) => String(row[key] ?? "").trim() === value));

    if (index === -1 && linkHeader) {
      const linkNumber = String(edit.matchRow?.[linkHeader] ?? edit.updatedRow?.[linkHeader] ?? "").trim();
      if (linkNumber) {
        index = editedRows.findIndex((row) => String(row[linkHeader] ?? "").trim() === linkNumber);
      }
    }

    if (index === -1) {
      const selectedRowKey = String(edit.selectedRowKey ?? "").trim();
      if (selectedRowKey !== "") {
        const rowIndex = Number(selectedRowKey);
        if (Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < editedRows.length) {
          index = rowIndex;
        }
      }
    }

    if (index === -1 && serialHeader) {
      const serialNumber = String(edit.serialNumber ?? "").trim();
      if (serialNumber) {
        index = editedRows.findIndex((row) => String(row[serialHeader] ?? "").trim() === serialNumber);
      }
    }

    if (index === -1) {
      continue;
    }

    editedRows[index] = {
      ...editedRows[index],
      ...edit.updatedRow,
    };
  }

  return editedRows;
}

async function loadPublishedEdits(env: Env): Promise<AcceptedEditRecord[]> {
  if (publishedEditsCache) {
    return publishedEditsCache.items.map((item) => ({
      ...item,
      matchRow: { ...(item.matchRow ?? {}) },
      updatedRow: { ...(item.updatedRow ?? {}) },
    }));
  }

  const sources = [
    (env.RSACS_PUBLISHED_EDITS_URL || "").trim(),
    (env.RSACS_PUBLISHED_EDITS_FALLBACK_URL || "").trim(),
  ].filter(Boolean);

  if (sources.length === 0) {
    return [];
  }

  let lastError: unknown = null;

  for (const sourceUrl of sources) {
    try {
      const response = await fetch(sourceUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch published edits (${response.status}).`);
      }

      const parsed = (await response.json()) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }

      const items = parsed
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
          .map((item) => ({
            id: String(item.id ?? ""),
            acceptedAt: String(item.acceptedAt ?? ""),
            selectedRowKey: String(item.selectedRowKey ?? "").trim(),
            serialNumber: String(item.serialNumber ?? ""),
            matchRow: item.matchRow && typeof item.matchRow === "object" ? Object.fromEntries(Object.entries(item.matchRow as Record<string, unknown>).map(([key, value]) => [key, String(value ?? "")])) : {},
            updatedRow: item.updatedRow && typeof item.updatedRow === "object" ? Object.fromEntries(Object.entries(item.updatedRow as Record<string, unknown>).map(([key, value]) => [key, String(value ?? "")])) : {},
          }))
          .filter((item) => item.id.length > 0);

      publishedEditsCache = {
        items,
        loadedAt: Date.now(),
      };

      return items.map((item) => ({
        ...item,
        matchRow: { ...(item.matchRow ?? {}) },
        updatedRow: { ...(item.updatedRow ?? {}) },
      }));
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Failed to fetch published edits.");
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

function normalizeSnapshot(raw: unknown): RsacsSnapshot | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const input = raw as Record<string, unknown>;
  const headers = Array.isArray(input.headers) ? input.headers.map((h) => String(h || "")) : [];
  const rows = Array.isArray(input.rows)
    ? input.rows
        .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
        .map((row) =>
          Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v == null ? "" : String(v)]))
        )
    : [];

  if (headers.length === 0 || rows.length === 0) {
    return null;
  }

  const searchableRows = Array.isArray(input.searchableRows)
    ? input.searchableRows.map((entry) => String(entry || "").toLowerCase())
    : rows.map((row) => headers.map((header) => (row[header] || "").toLowerCase()).join(" "));

  if (searchableRows.length !== rows.length) {
    return null;
  }

  const tokenIndexRaw =
    input.searchTokenIndex && typeof input.searchTokenIndex === "object"
      ? (input.searchTokenIndex as Record<string, unknown>)
      : {};

  const normalizedSearchTokenIndex: Record<string, number[]> = {};
  for (const [token, value] of Object.entries(tokenIndexRaw)) {
    if (!Array.isArray(value)) {
      continue;
    }

    const normalized = value
      .map((item) => Number(item))
      .filter((item) => Number.isInteger(item) && item >= 0 && item < rows.length) as number[];

    if (normalized.length > 0) {
      normalizedSearchTokenIndex[token.toLowerCase()] = normalized;
    }
  }

  const birthdayIndexRaw =
    input.birthdayIndex && typeof input.birthdayIndex === "object"
      ? (input.birthdayIndex as Record<string, unknown>)
      : {};

  const normalizedBirthdayIndex: Record<string, number[]> = {};
  for (const [bucket, value] of Object.entries(birthdayIndexRaw)) {
    if (!Array.isArray(value)) {
      continue;
    }

    const normalized = value
      .map((item) => Number(item))
      .filter((item) => Number.isInteger(item) && item >= 0 && item < rows.length) as number[];

    if (normalized.length > 0) {
      normalizedBirthdayIndex[bucket] = normalized;
    }
  }

  const countsRaw = input.counts && typeof input.counts === "object" ? (input.counts as Record<string, unknown>) : {};

  return {
    name: String(input.name || "RSACS Cadre List"),
    version: String(input.version || "none"),
    headers,
    rows,
    searchableRows,
    searchTokenIndex: normalizedSearchTokenIndex,
    birthdayIndex: normalizedBirthdayIndex,
    counts: {
      aao1: Number(countsRaw.aao1 || 0),
      aao2: Number(countsRaw.aao2 || 0),
      jra: Number(countsRaw.jra || 0),
    },
  };
}

async function loadSnapshot(env: Env): Promise<RsacsSnapshot> {
  const now = Date.now();
  const baseSnapshotUrl = (env.RSACS_BASE_SNAPSHOT_URL || "").trim();
  const publishedEditsUrl = (env.RSACS_PUBLISHED_EDITS_URL || "").trim();
  const acceptedSnapshotUrl = (env.RSACS_ACCEPTED_SNAPSHOT_URL || "").trim();
  const snapshotUrl = (env.RSACS_SNAPSHOT_URL || "").trim();
  const snapshotCacheTtlMs = toPositiveInt(env.SNAPSHOT_CACHE_TTL_MS, DEFAULT_SNAPSHOT_CACHE_TTL_MS);

  if (snapshotCache && now - snapshotCache.loadedAt < snapshotCacheTtlMs) {
    return snapshotCache.snapshot;
  }

  // Prefer the pre-merged accepted snapshot source. This keeps worker reads
  // lightweight and avoids merge drift between multiple upstream sources.
  if (acceptedSnapshotUrl) {
    const response = await fetch(acceptedSnapshotUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch accepted RSACS snapshot (${response.status}).`);
    }

    const parsed = normalizeSnapshot(await response.json());
    if (!parsed) {
      throw new Error("Accepted RSACS snapshot JSON shape is invalid.");
    }

    if (!snapshotCache || snapshotCache.signature !== parsed.version) {
      searchResultsCache.clear();
      routeResponseCache.clear();
    }

    snapshotCache = {
      snapshot: parsed,
      loadedAt: now,
      signature: parsed.version,
    };

    return parsed;
  }

  // Fallback to merged snapshot endpoint when accepted snapshot URL is not set.
  if (snapshotUrl) {
    const response = await fetch(snapshotUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch RSACS snapshot (${response.status}).`);
    }

    const parsed = normalizeSnapshot(await response.json());
    if (!parsed) {
      throw new Error("RSACS snapshot JSON shape is invalid.");
    }

    if (!snapshotCache || snapshotCache.signature !== parsed.version) {
      searchResultsCache.clear();
      routeResponseCache.clear();
    }

    snapshotCache = {
      snapshot: parsed,
      loadedAt: now,
      signature: parsed.version,
    };

    return parsed;
  }

  // Prefer dedicated accepted snapshot when available so recently accepted edits
  // show up without waiting for published-edits pipeline.
  if (baseSnapshotUrl && acceptedSnapshotUrl) {
    try {
      const [baseResponse, acceptedResponse] = await Promise.all([
        fetch(baseSnapshotUrl, { method: "GET", headers: { Accept: "application/json" }, cache: "no-store" }),
        fetch(acceptedSnapshotUrl, { method: "GET", headers: { Accept: "application/json" }, cache: "no-store" }),
      ]);

      if (!baseResponse.ok) {
        throw new Error(`Failed to fetch base RSACS snapshot (${baseResponse.status}).`);
      }

      if (!acceptedResponse.ok) {
        throw new Error(`Failed to fetch accepted RSACS snapshot (${acceptedResponse.status}).`);
      }

      const [baseSnapshotRaw, acceptedSnapshotRaw] = await Promise.all([baseResponse.json(), acceptedResponse.json()]);

      const baseSnapshot = normalizeSnapshot(baseSnapshotRaw);
      const acceptedSnapshot = normalizeSnapshot(acceptedSnapshotRaw);

      if (!baseSnapshot || !acceptedSnapshot) {
        throw new Error("RSACS snapshot JSON shape is invalid.");
      }

      // Build a map of accepted rows by a stable key (prefer serial/link headers)
      const keyHeaders = [
        baseSnapshot.headers.find((h) => h.toLowerCase().replace(/[^a-z0-9]/g, "") === "sno" || h.toLowerCase().includes("s. no") || h.toLowerCase().includes("sno")),
        baseSnapshot.headers.find((h) => h.toLowerCase().replace(/[^a-z0-9]/g, "") === "linkno" || h.toLowerCase().includes("link")),
      ].filter(Boolean) as string[];

      const acceptedMap = new Map<string, RsacsRow>();
      if (keyHeaders.length > 0) {
        const keyHeader = keyHeaders[0];
        for (const row of acceptedSnapshot.rows) {
          const key = String(row[keyHeader] ?? "").trim();
          if (key) acceptedMap.set(key, row);
        }
      }

      // Merge: prefer accepted row when key matches, otherwise fallback to base row
      const mergedRows: RsacsRow[] = baseSnapshot.rows.map((baseRow) => {
        if (acceptedMap.size > 0) {
          const keyHeader = keyHeaders[0];
          const k = String(baseRow[keyHeader] ?? "").trim();
          if (k && acceptedMap.has(k)) {
            return acceptedMap.get(k)!;
          }
        }
        return baseRow;
      });

      const searchableRows = mergedRows.map((row) => buildSearchableRow(row, baseSnapshot.headers));
      const indexes = buildSnapshotIndexes(mergedRows, baseSnapshot.headers);
      const counts: RsacsCounts = { aao1: 0, aao2: 0, jra: 0 };
      const postHeader = baseSnapshot.headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post") || null;

      if (postHeader) {
        for (const row of mergedRows) {
          const postValue = normalizePostValue(row[postHeader] || "");
          const key = getCountKey(postValue);
          if (key) {
            counts[key] += 1;
          }
        }
      }

      const mergedSnapshot: RsacsSnapshot = {
        ...baseSnapshot,
        rows: mergedRows,
        searchableRows,
        searchTokenIndex: indexes.searchTokenIndex,
        birthdayIndex: indexes.birthdayIndex,
        counts,
        version: `${baseSnapshot.version}|accepted:${acceptedSnapshot.version}`,
      };

      if (!snapshotCache || snapshotCache.signature !== mergedSnapshot.version) {
        searchResultsCache.clear();
        routeResponseCache.clear();
      }

      snapshotCache = {
        snapshot: mergedSnapshot,
        loadedAt: now,
        signature: mergedSnapshot.version,
      };

      return mergedSnapshot;
    } catch {
      // Fall through to published-edits mode when accepted snapshot source is unavailable.
    }
  }

  if (baseSnapshotUrl && publishedEditsUrl) {
    const baseResponse = await fetch(baseSnapshotUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!baseResponse.ok) {
      throw new Error(`Failed to fetch base RSACS snapshot (${baseResponse.status}).`);
    }

    const [baseSnapshotRaw, publishedEdits] = await Promise.all([
      baseResponse.json(),
      loadPublishedEdits(env),
    ]);

    const baseSnapshot = normalizeSnapshot(baseSnapshotRaw);
    if (!baseSnapshot) {
      throw new Error("Base RSACS snapshot JSON shape is invalid.");
    }

    const mergedRows = applyAcceptedEditsToRows(baseSnapshot.rows, publishedEdits);
    const searchableRows = mergedRows.map((row) => buildSearchableRow(row, baseSnapshot.headers));
    const indexes = buildSnapshotIndexes(mergedRows, baseSnapshot.headers);
    const counts: RsacsCounts = { aao1: 0, aao2: 0, jra: 0 };
    const postHeader = baseSnapshot.headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post") || null;

    if (postHeader) {
      for (const row of mergedRows) {
        const postValue = normalizePostValue(row[postHeader] || "");
        const key = getCountKey(postValue);
        if (key) {
          counts[key] += 1;
        }
      }
    }

    const mergedSnapshot: RsacsSnapshot = {
      ...baseSnapshot,
      rows: mergedRows,
      searchableRows,
      searchTokenIndex: indexes.searchTokenIndex,
      birthdayIndex: indexes.birthdayIndex,
      counts,
      version: `${baseSnapshot.version}|${getPublishedEditsSignature(publishedEdits)}`,
    };

    if (!snapshotCache || snapshotCache.signature !== mergedSnapshot.version) {
      searchResultsCache.clear();
      routeResponseCache.clear();
    }

    snapshotCache = {
      snapshot: mergedSnapshot,
      loadedAt: now,
      signature: mergedSnapshot.version,
    };

    return mergedSnapshot;
  }

  if (!snapshotUrl) {
    throw new Error("RSACS_SNAPSHOT_URL is missing.");
  }

  const response = await fetch(snapshotUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch RSACS snapshot (${response.status}).`);
  }

  const parsed = normalizeSnapshot(await response.json());
  if (!parsed) {
    throw new Error("RSACS snapshot JSON shape is invalid.");
  }

  if (!snapshotCache || snapshotCache.signature !== parsed.version) {
    searchResultsCache.clear();
    routeResponseCache.clear();
  }

  snapshotCache = {
    snapshot: parsed,
    loadedAt: now,
    signature: parsed.version,
  };

  return parsed;
}

function getCandidateRowIndices(searchTokenIndex: Record<string, number[]>, searchTokens: string[]): number[] | null {
  const uniqueTokens = Array.from(new Set(searchTokens.filter(Boolean)));
  if (uniqueTokens.length === 0) {
    return [];
  }

  const buckets = uniqueTokens
    .map((token) => searchTokenIndex[token])
    .filter((bucket): bucket is number[] => Array.isArray(bucket));

  if (buckets.length !== uniqueTokens.length) {
    return null;
  }

  buckets.sort((left, right) => left.length - right.length);
  let candidates = new Set(buckets[0]);

  for (let i = 1; i < buckets.length; i += 1) {
    const bucketSet = new Set(buckets[i]);
    candidates = new Set(Array.from(candidates).filter((index) => bucketSet.has(index)));
    if (candidates.size === 0) {
      break;
    }
  }

  return Array.from(candidates).sort((a, b) => a - b);
}

function getResponseCacheTtlMs(allRowsRequested: boolean): number {
  return allRowsRequested ? 30_000 : 15_000;
}

function routeCacheControl(allRowsRequested: boolean, env: Env): string {
  const allRowsMaxAge = toPositiveInt(env.ALL_ROWS_MAX_AGE, 30);
  const partialRowsMaxAge = toPositiveInt(env.PARTIAL_ROWS_MAX_AGE, 15);

  if (allRowsRequested) {
    const sMaxAge = Math.max(allRowsMaxAge, allRowsMaxAge * 2);
    const stale = Math.max(sMaxAge, sMaxAge * 2);
    return `public, max-age=${allRowsMaxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=${stale}`;
  }

  const sMaxAge = Math.max(partialRowsMaxAge, partialRowsMaxAge * 2);
  const stale = Math.max(sMaxAge, sMaxAge * 2);
  return `public, max-age=${partialRowsMaxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=${stale}`;
}

function buildResponsePayload(
  snapshot: RsacsSnapshot,
  selectedRows: RsacsRow[],
  matchedRows: number,
  counts: RsacsCounts
): RsacsRowsResponse {
  return {
    name: snapshot.name,
    headers: snapshot.headers,
    rows: selectedRows,
    totalRows: snapshot.rows.length,
    matchedRows,
    counts,
  };
}

async function handleRowsRequest(request: Request, env: Env, requestOrigin: string | null): Promise<Response> {
  const snapshot = await loadSnapshot(env);
  const now = Date.now();
  const url = new URL(request.url);

  const query = (url.searchParams.get("q") || "").trim().toLowerCase();
  const allRowsRequested = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  const requestedLimit = Math.max(1, Number.parseInt(url.searchParams.get("limit") || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT);
  const limit = allRowsRequested ? Number.MAX_SAFE_INTEGER : Math.min(MAX_LIMIT, requestedLimit);
  const searchTokens = query ? query.split(/\s+/).filter(Boolean) : [];

  const cacheKey = `${snapshot.version}|q=${query}|offset=${offset}|limit=${limit}|all=${allRowsRequested ? 1 : 0}`;
  const cachedRouteResponse = routeResponseCache.get(cacheKey);
  if (cachedRouteResponse && cachedRouteResponse.expiresAt > now) {
    return jsonResponse(cachedRouteResponse.payload, 200, env, requestOrigin, {
      "Cache-Control": routeCacheControl(allRowsRequested, env),
    });
  }

  const postHeader = snapshot.headers.find((header) => header.toLowerCase().replace(/[^a-z0-9]/g, "") === "post") || null;

  if (searchTokens.length === 0) {
    const pageRows = snapshot.rows.slice(offset, offset + limit);
    const payload = buildResponsePayload(snapshot, pageRows, snapshot.rows.length, snapshot.counts);

    const cacheTtlMs = getResponseCacheTtlMs(allRowsRequested);
    routeResponseCache.set(cacheKey, {
      payload,
      expiresAt: now + cacheTtlMs,
    });

    return jsonResponse(payload, 200, env, requestOrigin, {
      "Cache-Control": routeCacheControl(allRowsRequested, env),
    });
  }

  const searchCacheTtlMs = toPositiveInt(env.SEARCH_CACHE_TTL_MS, DEFAULT_SEARCH_CACHE_TTL_MS);
  let searchResult = searchResultsCache.get(query);
  if (!searchResult || searchResult.expiresAt <= now) {
    // Skip token index optimization and scan all rows using substring matching
    // This ensures prefix matching works (e.g., "shri" matches "shrimali")
    const indicesToScan = snapshot.rows.map((_, index) => index);

    const matchedIndices: number[] = [];
    const counts: RsacsCounts = { aao1: 0, aao2: 0, jra: 0 };

    for (const index of indicesToScan) {
      const searchable = snapshot.searchableRows[index] || "";
      if (!searchTokens.every((token) => searchable.includes(token))) {
        continue;
      }

      if (postHeader) {
        const postValue = normalizePostValue(snapshot.rows[index][postHeader] || "");
        const key = getCountKey(postValue);
        if (key) {
          counts[key] += 1;
        }
      }

      matchedIndices.push(index);
    }

    searchResult = {
      indices: matchedIndices,
      matchedRows: matchedIndices.length,
      counts,
      expiresAt: now + searchCacheTtlMs,
    };

    searchResultsCache.set(query, searchResult);
  }

  const pageEnd = offset + limit;
  const pageRows: RsacsRow[] = [];

  for (let i = offset; i < Math.min(pageEnd, searchResult.indices.length); i += 1) {
    pageRows.push(snapshot.rows[searchResult.indices[i]]);
  }

  const payload = buildResponsePayload(snapshot, pageRows, searchResult.matchedRows, {
    aao1: searchResult.counts.aao1,
    aao2: searchResult.counts.aao2,
    jra: searchResult.counts.jra,
  });

  const cacheTtlMs = getResponseCacheTtlMs(allRowsRequested);
  routeResponseCache.set(cacheKey, {
    payload,
    expiresAt: now + cacheTtlMs,
  });

  return jsonResponse(payload, 200, env, requestOrigin, {
    "Cache-Control": routeCacheControl(allRowsRequested, env),
  });
}

function getBirthdayBucketForDate(date: Date): string {
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getIstNow(): Date {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000);
}

function getIstDateKeyFromIstDate(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

async function prewarmBirthdayCacheForDate(env: Env, dateKey: string): Promise<void> {
  const request = new Request(`https://worker.local/api/rsacs/birthdays?date=${encodeURIComponent(dateKey)}`);
  await handleBirthdaysRequest(request, env, null);
}

async function handleBirthdaysRequest(request: Request, env: Env, requestOrigin: string | null): Promise<Response> {
  const snapshot = await loadSnapshot(env);
  const now = Date.now();
  const birthdaysCacheTtlMs = 15 * 60 * 1000; // 15 minutes

  const url = new URL(request.url);
  const dateParam = url.searchParams.get("date");

  let targetDate: Date;
  if (dateParam) {
    const match = dateParam.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    targetDate = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date();
  } else {
    targetDate = new Date();
  }

  const dateKey = targetDate.toISOString().slice(0, 10);
  const cacheKey = `${dateKey}|${snapshot.version}`;
  const cached = birthdayResponseCache.get(cacheKey);

  if (cached && cached.expiresAt > now) {
    return jsonResponse(cached.payload, 200, env, requestOrigin, {
      "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=86400",
    });
  }

  const bucket = getBirthdayBucketForDate(targetDate);
  const rowIndices = snapshot.birthdayIndex?.[bucket] ?? [];

  const dobHeader = snapshot.headers.find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "dob" || normalized === "dateofbirth" || normalized === "birthdate" || normalized === "birth";
  });

  if (!dobHeader || rowIndices.length === 0) {
    const payload: BirthdayResponse = { date: dateKey, count: 0, birthdays: [] };
    birthdayResponseCache.set(cacheKey, { payload, expiresAt: now + birthdaysCacheTtlMs });
    return jsonResponse(payload, 200, env, requestOrigin, {
      "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=86400",
    });
  }

  const nameHeader = snapshot.headers.find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "name" || normalized === "fullname" || normalized === "employee";
  }) ?? snapshot.headers[0];
  const postHeader = snapshot.headers.find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "post" || normalized === "designation" || normalized === "postname";
  });
  const presentPostingHeader = snapshot.headers.find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "presentposting" || normalized === "present" || normalized === "posting" || normalized === "present_posting";
  });
  const linkHeader = snapshot.headers.find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "linkno" || normalized === "link" || normalized === "linknumber" || normalized === "link_no";
  });
  const mobileHeader = snapshot.headers.find((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normalized === "mobile" || normalized === "phone" || normalized === "contact" || normalized === "mobile_no";
  });

  const birthdays: BirthdayRow[] = rowIndices.map((index) => {
    const row = snapshot.rows[index];
    return {
      name: String(row[nameHeader] ?? "").trim(),
      dob: String(row[dobHeader] ?? "").trim(),
      post: postHeader ? String(row[postHeader] ?? "").trim() : "",
      presentPosting: presentPostingHeader ? String(row[presentPostingHeader] ?? "").trim() : "",
      linkno: linkHeader ? String(row[linkHeader] ?? "").trim() : "",
      mobile: mobileHeader ? String(row[mobileHeader] ?? "").trim() : "",
    };
  });

  const payload: BirthdayResponse = {
    date: dateKey,
    count: birthdays.length,
    birthdays,
  };

  birthdayResponseCache.set(cacheKey, { payload, expiresAt: now + birthdaysCacheTtlMs });
  return jsonResponse(payload, 200, env, requestOrigin, {
    "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=86400",
  });
}

async function handleGdriveFilesRequest(env: Env, requestOrigin: string | null): Promise<Response> {
  const now = Date.now();
  const driveCacheTtlMs = toPositiveInt(env.GDRIVE_CACHE_TTL_MS, 3_600_000); // 1 hour default

  // Check cache
  if (driveFilesCache && driveFilesCache.expiresAt > now) {
    return jsonResponse({ files: driveFilesCache.files }, 200, env, requestOrigin, {
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=7200",
    });
  }

  const folderId = env.GOOGLE_DRIVE_FOLDER_ID || "13vw9Eu6maUy7eYXwV435K9_xOV4VZzg9";
  const apiKey = env.GOOGLE_DRIVE_API_KEY || "AIzaSyA3gXvb7c2ea6Pyk-7u4YUinKbOzI5t12M";

  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false`,
    fields: "files(id,name,mimeType,webViewLink)",
    orderBy: "createdTime desc",
    pageSize: "200",
    key: apiKey,
  });

  try {
    const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cf: {
        cacheEverything: true,
        cacheTtl: Math.max(1, Math.floor(driveCacheTtlMs / 1000)),
      },
    } as RequestInit & { cf: { cacheEverything: boolean; cacheTtl: number } });

    if (!response.ok) {
      throw new Error(`Google Drive API returned ${response.status}`);
    }

    const data = (await response.json()) as { files?: DriveFile[] };
    const files = data.files || [];

    driveFilesCache = {
      files,
      expiresAt: now + driveCacheTtlMs,
    };

    return jsonResponse({ files }, 200, env, requestOrigin, {
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=7200",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return jsonResponse({ error: message }, 502, env, requestOrigin, {
      "Cache-Control": "no-store",
    });
  }
}

async function handleInternalRefreshRequest(request: Request, env: Env): Promise<Response> {
  const configuredSecret = (env.INTERNAL_REFRESH_SECRET || "").trim();
  if (!configuredSecret) {
    return new Response(JSON.stringify({ error: "Refresh secret is not configured." }), {
      status: 503,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const providedSecret = (request.headers.get("x-rsacs-refresh-secret") || "").trim();
  if (!providedSecret || providedSecret !== configuredSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized." }), {
      status: 401,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  resetRsacsCaches();

  return new Response(JSON.stringify({ refreshed: true, at: new Date().toISOString() }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export default {
  async scheduled(_event: { scheduledTime: number }, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil((async () => {
      const istNow = getIstNow();
      const hour = istNow.getUTCHours();
      const minute = istNow.getUTCMinutes();

      const todayKey = getIstDateKeyFromIstDate(istNow);
      const tomorrow = new Date(istNow.getTime());
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const tomorrowKey = getIstDateKeyFromIstDate(tomorrow);

      if (hour === 23 && minute >= 55) {
        await prewarmBirthdayCacheForDate(env, tomorrowKey);
      }

      if (hour === 0 && minute < 5) {
        await prewarmBirthdayCacheForDate(env, todayKey);

        const refreshUrl = (env.BIRTHDAY_REFRESH_URL || "").trim();
        const refreshSecret = (env.INTERNAL_REFRESH_SECRET || "").trim();

        if (refreshUrl && refreshSecret) {
          await fetch(refreshUrl, {
            method: "POST",
            headers: {
              "x-rsacs-refresh-secret": refreshSecret,
              Accept: "application/json",
            },
            cache: "no-store",
          });
        }
      }
    })());
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const requestOrigin = request.headers.get("Origin");

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: withCors(new Headers(), env, requestOrigin),
      });
    }

    const url = new URL(request.url);

    if (url.pathname === "/internal/rsacs/refresh") {
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed." }), {
          status: 405,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }

      return await handleInternalRefreshRequest(request, env);
    }

    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed." }, 405, env, requestOrigin, {
        "Cache-Control": "no-store",
      });
    }
    
    if (url.pathname === "/api/rsacs/birthdays") {
      return await handleBirthdaysRequest(request, env, requestOrigin);
    }

    if (url.pathname === "/api/gdrive-files") {
      return await handleGdriveFilesRequest(env, requestOrigin);
    }

    if (url.pathname !== "/api/rsacs/rows") {
      return jsonResponse({ error: "Not found." }, 404, env, requestOrigin, {
        "Cache-Control": "no-store",
      });
    }

    try {
      return await handleRowsRequest(request, env, requestOrigin);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      return jsonResponse({ error: message }, 502, env, requestOrigin, {
        "Cache-Control": "no-store",
      });
    }
  },
};
