import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { kv } from "@vercel/kv";
import { readMergedRsacsData } from "@/lib/rsacs-data";

export type AcceptedEditRecord = {
  id: string;
  feedbackId: string;
  acceptedAt: string;
  selectedRowKey?: string;
  serialNumber: string;
  rowLabel: string;
  reason: string;
  matchRow: Record<string, string>;
  updatedRow: Record<string, string>;
  appliedRow?: Record<string, string>;
};

const ACCEPTED_EDITS_KV_KEY = "accepted-edits-live";
const ACCEPTED_RSACS_SNAPSHOT_KV_KEY = "accepted-rsacs-snapshot";
const PUBLISHED_ACCEPTED_EDITS_FILE_PATH = path.join(process.cwd(), "data", "published-accepted-edits.json");
const ACCEPTED_EDITS_CACHE_TTL_MS = process.env.NODE_ENV === "development" ? 1500 : 5000;

type AcceptedRsacsSnapshot = Awaited<ReturnType<typeof readMergedRsacsData>> & {
  baseVersion: string;
  version: string;
  searchTokenIndex: Record<string, number[]>;
  birthdayIndex: Record<string, number[]>;
};

type CachedAcceptedEdits = {
  source: "file" | "kv";
  cachedAt: number;
  fileMtimeMs: number;
  items: AcceptedEditRecord[];
};

let acceptedEditsCache: CachedAcceptedEdits | null = null;
let pendingAcceptedResultEditsRead: Promise<AcceptedEditRecord[]> | null = null;

function isKvConfigured(): boolean {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

function normalizeCellValue(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizePostValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function getCountKey(postValue: string): keyof AcceptedRsacsSnapshot["counts"] | null {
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

function findBirthdayHeader(headers: string[]): string | null {
  return (
    headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalized === "dob" || normalized === "dateofbirth" || normalized === "birthdate" || normalized === "birth";
    }) ?? null
  );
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

function getAcceptedEditsSignature(acceptedEdits: AcceptedEditRecord[]): string {
  if (acceptedEdits.length === 0) {
    return "none";
  }

  return acceptedEdits.map((edit) => `${edit.id}:${edit.acceptedAt}`).join("|");
}

async function buildAcceptedRsacsSnapshot(acceptedEdits: AcceptedEditRecord[]): Promise<AcceptedRsacsSnapshot> {
  const merged = await readMergedRsacsData();
  const rows = applyAcceptedEditsToRows(merged.rows, acceptedEdits);
  const searchableRows = rows.map((row) => buildSearchableRow(row, merged.headers));
  const indexes = buildSnapshotIndexes(rows, merged.headers);
  const counts = {
    aao1: 0,
    aao2: 0,
    jra: 0,
  };
  const postHeader = merged.headers.find((header) => normalizeHeader(header) === "post") ?? null;

  if (postHeader) {
    for (const row of rows) {
      const postValue = normalizePostValue(String(row[postHeader] ?? ""));
      const key = getCountKey(postValue);
      if (key) {
        counts[key] += 1;
      }
    }
  }

  return {
    name: merged.name,
    baseVersion: merged.version,
    version: getAcceptedEditsSignature(acceptedEdits),
    headers: merged.headers,
    rows,
    searchableRows,
    searchTokenIndex: indexes.searchTokenIndex,
    birthdayIndex: indexes.birthdayIndex,
    counts,
  };
}

export async function readAcceptedRsacsSnapshot(): Promise<AcceptedRsacsSnapshot> {
  const merged = await readMergedRsacsData();

  // Prefer a prebuilt snapshot in KV to avoid rebuilding on every request
  if (isKvConfigured()) {
    try {
      const parsed = (await kv.get<unknown>(ACCEPTED_RSACS_SNAPSHOT_KV_KEY)) ?? (await kv.get<unknown>("published-rsacs-snapshot"));
      if (parsed && typeof parsed === "object") {
        const snapshot = parsed as Partial<AcceptedRsacsSnapshot>;
        if (snapshot.baseVersion === merged.version) {
          return snapshot as AcceptedRsacsSnapshot;
        }
      }
    } catch {
      // Fall through to rebuild below
    }
  }

  const publishedEdits = await readAcceptedResultEditsList();
  const rebuiltSnapshot = await buildAcceptedRsacsSnapshot(publishedEdits);

  if (isKvConfigured()) {
    try {
      await kv.set(ACCEPTED_RSACS_SNAPSHOT_KV_KEY, rebuiltSnapshot);
    } catch {
      // Ignore KV write failures; the rebuilt snapshot is still returned.
    }
  }

  return rebuiltSnapshot;
}

function findSerialHeader(headers: string[]): string | null {
  return (
    headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalized === "sno" || normalized === "serialno" || normalized === "srno";
    }) ?? null
  );
}

function findLinkHeader(headers: string[]): string | null {
  return (
    headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalized === "linkno" || normalized === "linknumber" || normalized === "linkno";
    }) ?? null
  );
}

function getRecordFieldValue(record: AcceptedEditRecord, candidateHeaders: string[]): string {
  const normalizedCandidates = candidateHeaders.map((header) => normalizeHeader(header));
  const sourceRows = [record.matchRow ?? {}, record.updatedRow ?? {}];

  for (const sourceRow of sourceRows) {
    for (const [key, value] of Object.entries(sourceRow)) {
      if (normalizedCandidates.includes(normalizeHeader(key))) {
        return normalizeCellValue(String(value ?? ""));
      }
    }
  }

  return "";
}

function createStableAcceptedEditId(raw: Record<string, unknown>, matchRow: Record<string, string>, updatedRow: Record<string, string>): string {
  const explicitId = String(raw.id ?? "").trim();
  if (explicitId) {
    return explicitId;
  }

  const fingerprint = JSON.stringify({
    feedbackId: String(raw.feedbackId ?? ""),
    acceptedAt: String(raw.acceptedAt ?? ""),
    selectedRowKey: String(raw.selectedRowKey ?? ""),
    serialNumber: String(raw.serialNumber ?? ""),
    rowLabel: String(raw.rowLabel ?? ""),
    reason: String(raw.reason ?? ""),
    matchRow,
    updatedRow,
  });

  return `accepted-${createHash("sha1").update(fingerprint).digest("hex").slice(0, 12)}`;
}

function getRowIdentity(record: AcceptedEditRecord): string {
  const linkNumber = getRecordFieldValue(record, ["linkno", "link number", "link_no", "linknumber"]);
  if (linkNumber) {
    return `link:${linkNumber.toLowerCase()}`;
  }

  const serial = normalizeCellValue(String(record.serialNumber ?? ""));
  if (serial) {
    return `serial:${serial.toLowerCase()}`;
  }

  const label = normalizeCellValue(String(record.rowLabel ?? ""));
  if (label) {
    return `label:${label.toLowerCase()}`;
  }

  const keys = Object.keys(record.matchRow ?? {}).sort();
  const signature = keys.map((key) => `${key}:${normalizeCellValue(String(record.matchRow[key] ?? ""))}`).join("|");
  return `row:${signature}`;
}

function isNoOpAcceptedEdit(record: AcceptedEditRecord, baselineRowOverride?: Record<string, string>): boolean {
  const matchRow = baselineRowOverride ?? record.matchRow ?? {};
  const updatedRow = record.updatedRow ?? {};
  const keys = new Set([...Object.keys(matchRow), ...Object.keys(updatedRow)]);

  if (keys.size === 0) {
    return true;
  }

  for (const key of keys) {
    const before = normalizeCellValue(String(matchRow[key] ?? ""));
    const after = normalizeCellValue(String(updatedRow[key] ?? ""));
    if (before !== after) {
      return false;
    }
  }

  return true;
}

async function findOriginalRsasRow(record: AcceptedEditRecord): Promise<Record<string, string> | null> {
  const merged = await readMergedRsacsData();

  const selectedRowKey = String(record.selectedRowKey ?? "").trim();
  if (selectedRowKey !== "") {
    const rowIndex = Number(selectedRowKey);
    if (Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < merged.rows.length) {
      return merged.rows[rowIndex];
    }
  }

  const linkNumber = getRecordFieldValue(record, ["linkno", "link number", "link_no", "linknumber"]);
  if (linkNumber) {
    const linkHeader = findLinkHeader(merged.headers);
    if (linkHeader) {
      const linkMatch = merged.rows.find((row) => normalizeCellValue(String(row[linkHeader] ?? "")) === linkNumber);
      if (linkMatch) {
        return linkMatch;
      }
    }
  }

  const serialNumber = normalizeCellValue(String(record.serialNumber ?? ""));
  if (!serialNumber) {
    const rowLabel = normalizeCellValue(String(record.rowLabel ?? ""));
    if (rowLabel) {
      return (
        merged.rows.find((row) =>
          Object.values(row).some((value) => normalizeCellValue(String(value ?? "")) === rowLabel)
        ) ?? null
      );
    }

    return null;
  }

  const serialHeader = findSerialHeader(merged.headers) ?? merged.headers[0];

  return (
    merged.rows.find(
      (row) => normalizeCellValue(String(row[serialHeader] ?? "")) === serialNumber
    ) ?? null
  );
}

function normalizeAcceptedEditsList(list: AcceptedEditRecord[]): AcceptedEditRecord[] {
  const sortedNewestFirst = [...list].sort((a, b) => (a.acceptedAt < b.acceptedAt ? 1 : -1));
  const seenRows = new Set<string>();
  const deduped: AcceptedEditRecord[] = [];

  for (const item of sortedNewestFirst) {
    if (isNoOpAcceptedEdit(item)) {
      continue;
    }

    const identity = getRowIdentity(item);
    if (seenRows.has(identity)) {
      continue;
    }

    seenRows.add(identity);
    deduped.push(item);
  }

  return deduped;
}

function normalizeAcceptedResultEditsList(list: AcceptedEditRecord[]): AcceptedEditRecord[] {
  const sortedNewestFirst = [...list].sort((a, b) => (a.acceptedAt < b.acceptedAt ? 1 : -1));
  // For published edits we want to keep only the latest edit for any given
  // row identity. Sort newest-first and drop earlier edits affecting the
  // same row so the published list contains at most one edit per row.
  const seenRows = new Set<string>();
  const preserved: AcceptedEditRecord[] = [];

  for (const item of sortedNewestFirst) {
    if (isNoOpAcceptedEdit(item)) {
      continue;
    }

    const identity = getRowIdentity(item);
    if (seenRows.has(identity)) {
      continue;
    }

    seenRows.add(identity);
    preserved.push(item);
  }

  return preserved;
}

function normalizeAcceptedEditIds(ids: string[]): string[] {
  return Array.from(
    new Set(
      ids
        .map((id) => String(id ?? "").trim())
        .filter((id) => id.length > 0)
    )
  );
}

function normalizeImportedAcceptedEditsList(list: AcceptedEditRecord[]): AcceptedEditRecord[] {
  const sortedNewestFirst = [...list].sort((a, b) => (a.acceptedAt < b.acceptedAt ? 1 : -1));
  const seenRows = new Set<string>();
  const deduped: AcceptedEditRecord[] = [];

  for (const item of sortedNewestFirst) {
    const identity = getRowIdentity(item);
    if (seenRows.has(identity)) {
      continue;
    }

    seenRows.add(identity);
    deduped.push(item);
  }

  return deduped;
}

function normalizeRecord(item: unknown): AcceptedEditRecord | null {
  if (!item || typeof item !== "object") {
    return null;
  }

  const raw = item as Record<string, unknown>;

  const matchRow = typeof raw.matchRow === "object" && raw.matchRow !== null ? (raw.matchRow as Record<string, string>) : {};
  const updatedRow = typeof raw.updatedRow === "object" && raw.updatedRow !== null ? (raw.updatedRow as Record<string, string>) : {};

  return {
    id: createStableAcceptedEditId(raw, matchRow, updatedRow),
    feedbackId: String(raw.feedbackId ?? ""),
    acceptedAt: String(raw.acceptedAt ?? ""),
    selectedRowKey: String(raw.selectedRowKey ?? ""),
    serialNumber: String(raw.serialNumber ?? ""),
    rowLabel: String(raw.rowLabel ?? ""),
    reason: String(raw.reason ?? ""),
    matchRow,
    updatedRow,
  };
}

function cloneAcceptedEditList(list: AcceptedEditRecord[]): AcceptedEditRecord[] {
  return list.map((item) => ({
    ...item,
    matchRow: { ...(item.matchRow ?? {}) },
    updatedRow: { ...(item.updatedRow ?? {}) },
  }));
}

async function readAcceptedEditsFromFile(
  filePath: string,
  normalizeList: (list: AcceptedEditRecord[]) => AcceptedEditRecord[] = normalizeAcceptedEditsList
): Promise<AcceptedEditRecord[]> {
  try {
    const raw = await readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return normalizeList(
      parsed
        .map((item) => normalizeRecord(item))
        .filter((item): item is AcceptedEditRecord => item !== null)
    );
  } catch {
    return [];
  }
}

async function writeAcceptedEditsToFile(filePath: string, list: AcceptedEditRecord[]): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(list, null, 2), "utf-8");
}

export async function readAcceptedEditsList(): Promise<AcceptedEditRecord[]> {
  if (isKvConfigured()) {
    try {
      const parsed = await kv.get<unknown>(ACCEPTED_EDITS_KV_KEY);
      if (!Array.isArray(parsed)) {
        return [];
      }

      return normalizeAcceptedEditsList(
        parsed
        .map((item) => normalizeRecord(item))
        .filter((item): item is AcceptedEditRecord => item !== null)
      );
    } catch {
      // Fall through to local file fallback.
    }
  }

  // Fall back to published edits file when no KV is available
  return readAcceptedEditsFromFile(PUBLISHED_ACCEPTED_EDITS_FILE_PATH);
}

export async function readAcceptedResultEditsList(): Promise<AcceptedEditRecord[]> {
  if (process.env.VERCEL) {
    if (isKvConfigured()) {
      try {
        const parsed = (await kv.get<unknown>(ACCEPTED_EDITS_KV_KEY)) ?? (await kv.get<unknown>("published-accepted-edit-requests"));
        if (Array.isArray(parsed)) {
          return normalizeAcceptedResultEditsList(
            parsed
              .map((item) => normalizeRecord(item))
              .filter((item): item is AcceptedEditRecord => item !== null)
          );
        }
      } catch {
        // Fall through to file fallback.
      }
    }

    // Prefer the published-accepted-edits file if it exists (kept in sync by build scripts)
    try {
      const published = await readAcceptedEditsFromFile(PUBLISHED_ACCEPTED_EDITS_FILE_PATH, normalizeAcceptedResultEditsList);
      if (published && published.length > 0) {
        return published;
      }
    } catch {
      // ignore and fall back
    }

    return readAcceptedEditsFromFile(PUBLISHED_ACCEPTED_EDITS_FILE_PATH, normalizeAcceptedResultEditsList);
  }

  const now = Date.now();

  if (acceptedEditsCache && now - acceptedEditsCache.cachedAt < ACCEPTED_EDITS_CACHE_TTL_MS) {
    return cloneAcceptedEditList(acceptedEditsCache.items);
  }

  if (pendingAcceptedResultEditsRead) {
    return cloneAcceptedEditList(await pendingAcceptedResultEditsRead);
  }

  pendingAcceptedResultEditsRead = (async () => {
    if (isKvConfigured()) {
      try {
        const parsed = (await kv.get<unknown>(ACCEPTED_EDITS_KV_KEY)) ?? (await kv.get<unknown>("published-accepted-edit-requests"));
        if (Array.isArray(parsed)) {
          const items = normalizeAcceptedResultEditsList(
            parsed
              .map((item) => normalizeRecord(item))
              .filter((item): item is AcceptedEditRecord => item !== null)
          );
          acceptedEditsCache = {
            source: "kv",
            cachedAt: Date.now(),
            fileMtimeMs: 0,
            items,
          };
          return items;
        }
      } catch {
        // Fall through to file fallback.
      }
    }

    const items = await readAcceptedEditsFromFile(PUBLISHED_ACCEPTED_EDITS_FILE_PATH, normalizeAcceptedResultEditsList);
    acceptedEditsCache = {
      source: "file",
      cachedAt: Date.now(),
      fileMtimeMs: 0,
      items,
    };
    return items;
  })();

  try {
    const items = await pendingAcceptedResultEditsRead;
    return cloneAcceptedEditList(items);
  } finally {
    pendingAcceptedResultEditsRead = null;
  }
}

export async function writeAcceptedEditsList(list: AcceptedEditRecord[]): Promise<void> {
  if (isKvConfigured()) {
    await kv.set(ACCEPTED_EDITS_KV_KEY, list);
    return;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "Accepted edits storage is not configured on Vercel. Add a Redis/KV integration and KV_* env vars."
    );
  }

  await mkdir(path.dirname(PUBLISHED_ACCEPTED_EDITS_FILE_PATH), { recursive: true });
  await writeFile(PUBLISHED_ACCEPTED_EDITS_FILE_PATH, JSON.stringify(list, null, 2), "utf-8");
}

export async function hydrateAcceptedEditRecord(record: AcceptedEditRecord): Promise<AcceptedEditRecord> {
  const originalRsasRow = await findOriginalRsasRow(record);
  const matchRowKeys = Object.keys(record.matchRow ?? {});

  return {
    ...record,
    matchRow: matchRowKeys.length > 0 ? record.matchRow : originalRsasRow ?? record.matchRow,
  };
}

export async function replaceAcceptedEditsList(list: AcceptedEditRecord[]): Promise<void> {
  const hydrated = await Promise.all(list.map((record) => hydrateAcceptedEditRecord(record)));
  await writeAcceptedEditsList(normalizeImportedAcceptedEditsList(hydrated));
}

export async function writeAcceptedResultEditsList(list: AcceptedEditRecord[]): Promise<void> {
  const normalized = normalizeAcceptedResultEditsList(list);

  if (isKvConfigured()) {
    await kv.set(ACCEPTED_EDITS_KV_KEY, normalized);
    acceptedEditsCache = {
      source: "kv",
      cachedAt: Date.now(),
      fileMtimeMs: 0,
      items: cloneAcceptedEditList(normalized),
    };
    return;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "Published accepted edits storage is not configured on Vercel. Add a Redis/KV integration and KV_* env vars."
    );
  }

  await mkdir(path.dirname(PUBLISHED_ACCEPTED_EDITS_FILE_PATH), { recursive: true });
  await writeFile(PUBLISHED_ACCEPTED_EDITS_FILE_PATH, JSON.stringify(normalized, null, 2), "utf-8");
  acceptedEditsCache = {
    source: "file",
    cachedAt: Date.now(),
    fileMtimeMs: 0,
    items: cloneAcceptedEditList(normalized),
  };
}

async function rebuildAcceptedResultEditsWithAppliedRows(
  acceptedResultEdits: AcceptedEditRecord[]
): Promise<AcceptedEditRecord[]> {
  if (acceptedResultEdits.length === 0) {
    return [];
  }

  const merged = await readMergedRsacsData();
  const appliedRows = applyAcceptedEditsToRows(merged.rows, acceptedResultEdits);
  const serialHeader = findSerialHeader(merged.headers);
  const linkHeader = findLinkHeader(merged.headers);

  return acceptedResultEdits.map((edit) => {
    let appliedRowIndex = -1;

    // Try exact match on updatedRow
    const matchRowEntries = Object.entries(edit.matchRow).map(([key, value]) => [key, normalizeCellValue(value)] as const);
    appliedRowIndex = appliedRows.findIndex((row) => {
      return matchRowEntries.every(([key, value]) => normalizeCellValue(row[key] ?? "") === value);
    });

    // Try link number
    if (appliedRowIndex === -1 && linkHeader) {
      const linkNumber = getRecordFieldValue(edit, ["linkno", "link number", "link_no", "linknumber"]);
      if (linkNumber) {
        appliedRowIndex = appliedRows.findIndex((row) => normalizeCellValue(row[linkHeader] ?? "") === linkNumber);
      }
    }

    // Try selectedRowKey
    if (appliedRowIndex === -1) {
      const selectedRowKey = String(edit.selectedRowKey ?? "").trim();
      if (selectedRowKey !== "") {
        const rowIndex = Number(selectedRowKey);
        if (Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < appliedRows.length) {
          appliedRowIndex = rowIndex;
        }
      }
    }

    // Try serial number
    if (appliedRowIndex === -1 && serialHeader) {
      const serialNumber = normalizeCellValue(String(edit.serialNumber ?? ""));
      if (serialNumber) {
        appliedRowIndex = appliedRows.findIndex((row) => normalizeCellValue(row[serialHeader] ?? "") === serialNumber);
      }
    }

    if (appliedRowIndex === -1) {
      // Could not find the row, return as-is
      return edit;
    }

    // Store the applied row state in the accepted result edit
    return {
      ...edit,
      appliedRow: appliedRows[appliedRowIndex],
    };
  });
}

async function acceptAcceptedEditsByIds(ids: string[]): Promise<number> {
  const acceptedEdits = await readAcceptedEditsList();
  const acceptedResultEdits = await readAcceptedResultEditsList();
  const selectedIds = normalizeAcceptedEditIds(ids);
  const selectedIdSet = new Set(selectedIds);
  const items = selectedIds.length === 0 ? acceptedEdits : acceptedEdits.filter((item) => selectedIdSet.has(item.id));

  if (selectedIds.length > 0 && items.length === 0) {
    return 0;
  }

  const acceptedResultIdSet = new Set(acceptedResultEdits.map((item) => item.id));
  const movedItems = items.filter((item) => !acceptedResultIdSet.has(item.id));
  const remainingAcceptedEdits = acceptedEdits.filter((item) => !selectedIdSet.has(item.id));

  if (movedItems.length === 0) {
    if (remainingAcceptedEdits.length !== acceptedEdits.length) {
      await writeAcceptedEditsList(normalizeAcceptedEditsList(remainingAcceptedEdits));
    }

    return 0;
  }

  await writeAcceptedEditsList(normalizeAcceptedEditsList(remainingAcceptedEdits));
  const updatedAcceptedResultEdits = [...acceptedResultEdits, ...movedItems];

  // Rebuild accepted result edits with applied row state
  const acceptedResultEditsWithAppliedRows = await rebuildAcceptedResultEditsWithAppliedRows(updatedAcceptedResultEdits);
  await writeAcceptedResultEditsList(acceptedResultEditsWithAppliedRows);

  // Attempt to persist a prebuilt snapshot to KV so runtime reads can avoid rebuilding
  if (isKvConfigured()) {
    try {
      const snapshot = await buildAcceptedRsacsSnapshot(acceptedResultEditsWithAppliedRows);
      await kv.set(ACCEPTED_RSACS_SNAPSHOT_KV_KEY, snapshot);
    } catch {
      // If snapshot build or KV write fails, ignore — runtime will rebuild on demand
    }
  }

  return movedItems.length;
}

export async function acceptAcceptedEditRecord(record: AcceptedEditRecord): Promise<void> {
  const hydrated = await hydrateAcceptedEditRecord(record);

  if (isNoOpAcceptedEdit(hydrated, hydrated.matchRow ?? undefined)) {
    return;
  }

  const existing = await readAcceptedEditsList();
  const filtered = existing.filter((item) => getRowIdentity(item) !== getRowIdentity(hydrated));

  filtered.push(hydrated);
  await writeAcceptedEditsList(normalizeAcceptedEditsList(filtered));

  await acceptAcceptedEditsByIds([hydrated.id]);
}

export async function addAcceptedEditRecord(record: AcceptedEditRecord): Promise<void> {
  const existing = await readAcceptedEditsList();
  const identity = getRowIdentity(record);
  const filtered = existing.filter((item) => getRowIdentity(item) !== identity);
  const hydrated = await hydrateAcceptedEditRecord(record);

  if (!isNoOpAcceptedEdit(hydrated, hydrated.matchRow ?? undefined)) {
    filtered.push(hydrated);
  }

  await writeAcceptedEditsList(normalizeAcceptedEditsList(filtered));
}

export async function deleteAcceptedEditById(id: string): Promise<boolean> {
  const existing = await readAcceptedEditsList();
  const filtered = existing.filter((item) => item.id !== id);

  if (filtered.length === existing.length) {
    return false;
  }

  await writeAcceptedEditsList(filtered);
  return true;
}

export async function deleteAcceptedEditsByIds(ids: string[]): Promise<number> {
  const existing = await readAcceptedEditsList();
  const selectedIds = normalizeAcceptedEditIds(ids);

  if (selectedIds.length === 0) {
    return 0;
  }

  const selectedIdSet = new Set(selectedIds);
  const filtered = existing.filter((item) => !selectedIdSet.has(item.id));
  const deletedCount = existing.length - filtered.length;

  if (deletedCount === 0) {
    return 0;
  }

  await writeAcceptedEditsList(filtered);
  return deletedCount;
}

export async function deleteAcceptedResultEditsByIds(ids: string[]): Promise<number> {
  const existing = await readAcceptedResultEditsList();
  const selectedIds = normalizeAcceptedEditIds(ids);

  if (selectedIds.length === 0) {
    return 0;
  }

  const selectedIdSet = new Set(selectedIds);
  const filtered = existing.filter((item) => !selectedIdSet.has(item.id));
  const deletedCount = existing.length - filtered.length;

  if (deletedCount === 0) {
    return 0;
  }

  await writeAcceptedResultEditsList(filtered);

  return deletedCount;
}

export function applyAcceptedEditsToRows(
  rows: Record<string, string>[],
  acceptedEdits: AcceptedEditRecord[]
): Record<string, string>[] {
  const editedRows = [...rows];
  const serialHeader = rows.length > 0 ? findSerialHeader(Object.keys(rows[0])) : null;
  const linkHeader = rows.length > 0 ? findLinkHeader(Object.keys(rows[0])) : null;
  const orderedAcceptedEdits = [...acceptedEdits].sort((a, b) => {
    if (a.acceptedAt === b.acceptedAt) {
      return a.id.localeCompare(b.id);
    }

    return a.acceptedAt < b.acceptedAt ? -1 : 1;
  });

  for (const edit of orderedAcceptedEdits) {
    const matchRowEntries = Object.entries(edit.matchRow).map(([key, value]) => [key, normalizeCellValue(value)] as const);

    let index = editedRows.findIndex((row) => {
      return matchRowEntries.every(([key, value]) => normalizeCellValue(row[key] ?? "") === value);
    });

    if (index === -1 && linkHeader) {
      const linkNumber = getRecordFieldValue(edit, ["linkno", "link number", "link_no", "linknumber"]);
      if (linkNumber) {
        index = editedRows.findIndex((row) => normalizeCellValue(row[linkHeader] ?? "") === linkNumber);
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
      const serialNumber = normalizeCellValue(String(edit.serialNumber ?? ""));
      if (serialNumber) {
        index = editedRows.findIndex((row) => normalizeCellValue(row[serialHeader] ?? "") === serialNumber);
      }
    }

    if (index === -1) continue;

    editedRows[index] = {
      ...editedRows[index],
      ...edit.updatedRow,
    };
  }

  return editedRows;
}