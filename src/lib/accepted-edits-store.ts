import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { kv } from "@vercel/kv";
import { readMergedRsacsData } from "@/lib/rsacs-data";

export type EditRequest = {
  id: string;
  feedbackId: string;
  createdAt: string;
  selectedRowKey?: string;
  serialNumber: string;
  rowLabel: string;
  reason: string;
  matchRow: Record<string, string>;
  updatedRow: Record<string, string>;
};

export type AcceptedEdit = {
  id: string;
  feedbackId: string;
  acceptedAt: string;
  selectedRowKey?: string;
  serialNumber: string;
  rowLabel: string;
  reason: string;
  matchRow: Record<string, string>;
  updatedRow: Record<string, string>;
};

const EDIT_REQUESTS_KV_KEY = "edit-requests";
const ACCEPTED_EDITS_KV_KEY = "accepted-edits";
const ACCEPTED_RSACS_SNAPSHOT_FILE_PATH = path.join(process.cwd(), "data", "accepted-rsacs-snapshot.json");

type AcceptedRsacsSnapshot = Awaited<ReturnType<typeof readMergedRsacsData>> & {
  baseVersion: string;
  version: string;
  searchTokenIndex: Record<string, number[]>;
  birthdayIndex: Record<string, number[]>;
};

type CachedAcceptedRsacsSnapshot = {
  baseVersion: string;
  version: string;
  snapshot: AcceptedRsacsSnapshot;
  cachedAt: number;
};

let cachedAcceptedRsacsSnapshot: CachedAcceptedRsacsSnapshot | null = null;
const ACCEPTED_RSACS_SNAPSHOT_CACHE_TTL_MS = process.env.NODE_ENV === "development" ? 30 * 1000 : 5 * 60 * 1000;

function isKvConfigured(): boolean {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

function normalizeCellValue(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findRowFieldValue(row: Record<string, string> | undefined, headerNames: string[]): string {
  if (!row) {
    return "";
  }

  for (const [key, value] of Object.entries(row)) {
    if (headerNames.includes(normalizeHeader(key))) {
      return normalizeCellValue(String(value ?? ""));
    }
  }

  return "";
}

function buildAcceptedEditRowKey(edit: Pick<AcceptedEdit, "matchRow" | "serialNumber">): string {
  const matchRow = edit.matchRow || {};
  function normalizeForKey(value: string): string {
    return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  const serial = findRowFieldValue(matchRow, ["sno", "serialno", "srno"]) || normalizeCellValue(edit.serialNumber || "");
  const linkNo = findRowFieldValue(matchRow, ["linkno", "linknumber", "link"]);
  const name = findRowFieldValue(matchRow, ["name"]);
  const post = findRowFieldValue(matchRow, ["post"]);

  return [normalizeForKey(serial), normalizeForKey(linkNo), normalizeForKey(name), normalizeForKey(post)].join("|");
}

function dedupeAcceptedEditsByRowIdentity(edits: AcceptedEdit[]): AcceptedEdit[] {
  const ordered = [...edits].sort((left, right) => {
    if (left.acceptedAt === right.acceptedAt) {
      return left.id.localeCompare(right.id);
    }

    return left.acceptedAt < right.acceptedAt ? -1 : 1;
  });

  const latestByRow = new Map<string, AcceptedEdit>();

  for (const edit of ordered) {
    const rowKey = buildAcceptedEditRowKey(edit);
    latestByRow.set(rowKey, edit);
  }

  return Array.from(latestByRow.values()).sort((left, right) => {
    if (left.acceptedAt === right.acceptedAt) {
      return left.id.localeCompare(right.id);
    }

    return left.acceptedAt < right.acceptedAt ? 1 : -1;
  });
}

async function removeNoOpAcceptedEdits(edits: AcceptedEdit[]): Promise<AcceptedEdit[]> {
  if (edits.length === 0) return edits;

  const merged = await readMergedRsacsData();
  const rows = merged.rows;
  const headers = merged.headers;

  function findMatchingRowIndexForEdit(edit: AcceptedEdit): number {
    const serialHeader = rows.length > 0 ? findSerialHeader(headers) : null;
    const linkHeader = rows.length > 0 ? findLinkHeader(headers) : null;

    const matchRowEntries = Object.entries(edit.matchRow || {}).map(([key, value]) => [key, normalizeCellValue(String(value ?? ""))] as const);

    let index = rows.findIndex((row) => matchRowEntries.every(([key, value]) => normalizeCellValue(String(row[key] ?? "")) === value));

    if (index === -1 && linkHeader) {
      const linkNum = String(edit.matchRow["Link Number"] ?? edit.matchRow["link no"] ?? edit.matchRow["link"] ?? edit.matchRow["Link No"] ?? "").trim();
      if (linkNum) {
        index = rows.findIndex((row) => normalizeCellValue(String(row[linkHeader] ?? "")) === normalizeCellValue(linkNum));
      }
    }

    if (index === -1 && edit.selectedRowKey) {
      const rowIndex = Number(edit.selectedRowKey);
      if (Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < rows.length) {
        index = rowIndex;
      }
    }

    if (index === -1 && serialHeader && edit.serialNumber) {
      index = rows.findIndex((row) => normalizeCellValue(String(row[serialHeader] ?? "")) === normalizeCellValue(edit.serialNumber));
    }

    return index;
  }

  const result: AcceptedEdit[] = [];

  for (const edit of edits) {
    const idx = findMatchingRowIndexForEdit(edit);
    if (idx === -1) {
      // Keep edits we cannot confidently locate
      result.push(edit);
      continue;
    }

    const baseRow = rows[idx];

    // For strict comparison, consider union of headers and keys present in updatedRow/matchRow
    const keysToCheck = new Set<string>(headers.concat(Object.keys(edit.updatedRow || {}), Object.keys(edit.matchRow || {})));

    let differs = false;
    for (const header of keysToCheck) {
      const baseVal = normalizeCellValue(String(baseRow[header] ?? ""));
      const editVal = normalizeCellValue(String((edit.updatedRow && edit.updatedRow[header]) ?? (edit.matchRow && edit.matchRow[header]) ?? ""));
      if (baseVal !== editVal) {
        differs = true;
        break;
      }
    }

    if (differs) {
      result.push(edit);
    } else {
      // it's a no-op; skip it
    }
  }

  return result;
}

function normalizePostValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function getCountKey(postValue: string): "aao1" | "aao2" | "jra" | null {
  if (/\baao\s*[- ]?i\b|\baao\s*[- ]?1\b/.test(postValue)) return "aao1";
  if (/\baao\s*[- ]?ii\b|\baao\s*[- ]?2\b/.test(postValue)) return "aao2";
  if (/\bjra\b|junior accountant/.test(postValue)) return "jra";
  return null;
}

function buildSearchableRow(row: Record<string, string>, headers: string[]): string {
  return headers.map((header) => (row[header] || "").toLowerCase()).join(" ");
}

function getBirthdayBucket(value: string): string | null {
  if (!value) return null;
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
  if (Number.isNaN(parsedDate)) return null;
  const date = new Date(parsedDate);
  return `${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function findBirthdayHeader(headers: string[]): string | null {
  return headers.find((header) => {
    const normalized = normalizeHeader(header);
    return normalized === "dob" || normalized === "dateofbirth" || normalized === "birthdate" || normalized === "birth";
  }) ?? null;
}

function findSerialHeader(headers: string[]): string | null {
  return headers.find((header) => {
    const normalized = normalizeHeader(header);
    return normalized === "sno" || normalized === "serialno" || normalized === "srno";
  }) ?? null;
}

function findLinkHeader(headers: string[]): string | null {
  return headers.find((header) => {
    const normalized = normalizeHeader(header);
    return normalized === "linkno" || normalized === "linknumber";
  }) ?? null;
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

function getAcceptedEditsSignature(edits: AcceptedEdit[]): string {
  if (edits.length === 0) return "none";
  return edits.map((edit) => `${edit.id}:${edit.acceptedAt}`).join("|");
}

async function buildAcceptedRsacsSnapshot(acceptedEdits: AcceptedEdit[]): Promise<AcceptedRsacsSnapshot> {
  const dedupedAcceptedEdits = dedupeAcceptedEditsByRowIdentity(acceptedEdits);
  const merged = await readMergedRsacsData();
  const rows = applyAcceptedEditsToRows(merged.rows, dedupedAcceptedEdits);
  const searchableRows = rows.map((row) => buildSearchableRow(row, merged.headers));
  const indexes = buildSnapshotIndexes(rows, merged.headers);
  const counts = { aao1: 0, aao2: 0, jra: 0 };
  const postHeader = merged.headers.find((header) => normalizeHeader(header) === "post") ?? null;

  if (postHeader) {
    for (const row of rows) {
      const postValue = normalizePostValue(String(row[postHeader] ?? ""));
      const key = getCountKey(postValue);
      if (key) counts[key] += 1;
    }
  }

  return {
    name: merged.name,
    baseVersion: merged.version,
    version: getAcceptedEditsSignature(dedupedAcceptedEdits),
    headers: merged.headers,
    rows,
    searchableRows,
    searchTokenIndex: indexes.searchTokenIndex,
    birthdayIndex: indexes.birthdayIndex,
    counts,
  };
}

async function triggerWorkerRsacsRefresh(): Promise<void> {
  const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");
  const refreshSecret = (process.env.RSACS_WORKER_REFRESH_SECRET || process.env.INTERNAL_REFRESH_SECRET || "").trim();

  if (!workerBaseUrl || !refreshSecret) return;

  try {
    await fetch(`${workerBaseUrl}/internal/rsacs/refresh`, {
      method: "POST",
      headers: { "x-rsacs-refresh-secret": refreshSecret },
      cache: "no-store",
    });
  } catch {
    // Ignore worker refresh failures
  }
}

function isReadOnlySnapshotWriteError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as NodeJS.ErrnoException).code;
  return code === "EROFS" || code === "EACCES" || code === "EPERM";
}

async function persistAcceptedSnapshot(snapshot: AcceptedRsacsSnapshot): Promise<void> {
  try {
    await mkdir(path.dirname(ACCEPTED_RSACS_SNAPSHOT_FILE_PATH), { recursive: true });
    await writeFile(ACCEPTED_RSACS_SNAPSHOT_FILE_PATH, JSON.stringify(snapshot, null, 2), "utf-8");
  } catch (error) {
    // Vercel/serverless runtimes can have a read-only filesystem.
    if (isReadOnlySnapshotWriteError(error)) {
      return;
    }
    throw error;
  }
}

// ============ EDIT REQUESTS (Feedback Inbox) ============

export async function readEditRequests(): Promise<EditRequest[]> {
  console.log(`[readEditRequests] Reading from KV key: "${EDIT_REQUESTS_KV_KEY}"`);
  
  if (!isKvConfigured()) {
    console.log(`[readEditRequests] KV not configured, returning empty`);
    return [];
  }
  
  try {
    console.log(`[readEditRequests] Fetching from KV...`);
    const parsed = await kv.get<unknown>(EDIT_REQUESTS_KV_KEY);
    console.log(`[readEditRequests] Raw result from KV:`, parsed ? `${typeof parsed}` : "null");
    
    if (Array.isArray(parsed)) {
      const filtered = parsed.filter((item): item is EditRequest => item && typeof item === "object");
      console.log(`[readEditRequests] Found ${filtered.length} edit requests in KV`);
      return filtered;
    } else {
      console.log(`[readEditRequests] KV result is not an array, returning empty`);
    }
  } catch (error) {
    console.error(`[readEditRequests] KV read error:`, error);
  }
  return [];
}

export async function addEditRequest(request: EditRequest): Promise<void> {
  console.log(`[addEditRequest] Adding request id=${request.id}, feedbackId=${request.feedbackId}`);
  
  if (!isKvConfigured()) {
    console.error(`[addEditRequest] KV not configured!`);
    throw new Error("KV not configured");
  }
  
  console.log(`[addEditRequest] KV is configured`);
  const existing = await readEditRequests();
  console.log(`[addEditRequest] Found ${existing.length} existing requests in KV`);
  
  existing.push(request);
  console.log(`[addEditRequest] Adding new request, total will be ${existing.length}`);
  
  await kv.set(EDIT_REQUESTS_KV_KEY, existing);
  console.log(`[addEditRequest] Request added to edit-requests KV successfully`);
}

export async function deleteEditRequest(requestId: string): Promise<boolean> {
  if (!isKvConfigured()) throw new Error("KV not configured");
  
  const existing = await readEditRequests();
  const filtered = existing.filter((item) => item.id !== requestId);

  if (filtered.length === existing.length) return false;

  await kv.set(EDIT_REQUESTS_KV_KEY, filtered);
  return true;
}

// ============ ACCEPTED EDITS ============

export async function readAcceptedEditsList(): Promise<AcceptedEdit[]> {
  console.log(`[readAcceptedEditsList] Reading from KV key: "${ACCEPTED_EDITS_KV_KEY}"`);
  
  if (!isKvConfigured()) {
    console.log(`[readAcceptedEditsList] KV not configured, returning empty`);
    return [];
  }
  
  try {
    console.log(`[readAcceptedEditsList] Fetching from KV...`);
    const parsed = await kv.get<unknown>(ACCEPTED_EDITS_KV_KEY);
    console.log(`[readAcceptedEditsList] Raw result from KV:`, parsed ? `${typeof parsed}` : "null");
    
    if (Array.isArray(parsed)) {
      const filtered = parsed.filter((item): item is AcceptedEdit => item && typeof item === "object");
      const deduped = dedupeAcceptedEditsByRowIdentity(filtered);
      console.log(`[readAcceptedEditsList] Found ${filtered.length} accepted edits in KV, ${deduped.length} after row dedupe`);

      // Remove strict no-op edits (where accepted edit equals base row)
      try {
        const cleaned = await removeNoOpAcceptedEdits(deduped);
        if (cleaned.length !== deduped.length) {
          console.log(`[readAcceptedEditsList] Removing ${deduped.length - cleaned.length} no-op accepted edits`);
        }

        // Persist cleaned list back to KV to remove legacy duplicates/no-ops.
        if (cleaned.length !== filtered.length) {
          console.log(`[readAcceptedEditsList] Persisting cleaned accepted edits back to KV (changed ${filtered.length} -> ${cleaned.length})`);
          await kv.set(ACCEPTED_EDITS_KV_KEY, cleaned);
        }

        return cleaned;
      } catch (err) {
        console.error(`[readAcceptedEditsList] Error while removing no-op accepted edits:`, err);
        return deduped;
      }
    } else {
      console.log(`[readAcceptedEditsList] KV result is not an array, returning empty`);
    }
  } catch (error) {
    console.error(`[readAcceptedEditsList] KV read error:`, error);
  }
  return [];
}

export async function acceptEditRequest(request: EditRequest): Promise<void> {
  console.log(`[acceptEditRequest] Starting for request ${request.id}, feedbackId=${request.feedbackId}`);
  
  if (!isKvConfigured()) {
    console.error(`[acceptEditRequest] KV not configured!`);
    throw new Error("KV not configured");
  }
  
  console.log(`[acceptEditRequest] KV is configured`);

  // Remove from requests (support both request-id and feedback-id for older records)
  console.log(`[acceptEditRequest] Reading edit requests from KV...`);
  const pendingRequests = await readEditRequests();
  console.log(`[acceptEditRequest] Found ${pendingRequests.length} pending requests in KV`);
  
  const remainingRequests = pendingRequests.filter(
    (item) => item.id !== request.id && item.feedbackId !== request.feedbackId
  );
  console.log(`[acceptEditRequest] After filter: ${remainingRequests.length} requests will remain`);
  
  if (remainingRequests.length !== pendingRequests.length) {
    console.log(`[acceptEditRequest] Writing updated edit-requests KV...`);
    await kv.set(EDIT_REQUESTS_KV_KEY, remainingRequests);
    console.log(`[acceptEditRequest] edit-requests KV updated`);
  }

  // Add/update in accepted edits (idempotent by feedbackId)
  console.log(`[acceptEditRequest] Reading accepted edits from KV...`);
  const existing = await readAcceptedEditsList();
  console.log(`[acceptEditRequest] Found ${existing.length} accepted edits in KV`);

  const withoutSameFeedback = existing.filter((item) => item.feedbackId !== request.feedbackId);
  console.log(`[acceptEditRequest] After dedupe by feedbackId: ${withoutSameFeedback.length} edits`);
  
  const acceptedEdit: AcceptedEdit = {
    ...request,
    acceptedAt: new Date().toISOString(),
  };
  let dedupedAcceptedEdits = dedupeAcceptedEditsByRowIdentity([...withoutSameFeedback, acceptedEdit]);
  console.log(`[acceptEditRequest] After adding new edit and row dedupe: ${dedupedAcceptedEdits.length} edits`);

  // Remove no-op accepted edits (strict comparison to base snapshot)
  try {
    const cleaned = await removeNoOpAcceptedEdits(dedupedAcceptedEdits);
    if (cleaned.length !== dedupedAcceptedEdits.length) {
      console.log(`[acceptEditRequest] Removed ${dedupedAcceptedEdits.length - cleaned.length} no-op accepted edits before persisting`);
      dedupedAcceptedEdits = cleaned;
    }
  } catch (err) {
    console.error(`[acceptEditRequest] Failed to remove no-op accepted edits:`, err);
  }

  console.log(`[acceptEditRequest] Writing accepted-edits KV...`);
  await kv.set(ACCEPTED_EDITS_KV_KEY, dedupedAcceptedEdits);
  console.log(`[acceptEditRequest] accepted-edits KV updated successfully`);

  // Rebuild snapshot - data/build errors must propagate
  console.log(`[acceptEditRequest] Building snapshot...`);
  const snapshot = await buildAcceptedRsacsSnapshot(dedupedAcceptedEdits);
  console.log(`[acceptEditRequest] Snapshot built, persisting...`);
  await persistAcceptedSnapshot(snapshot);
  console.log(`[acceptEditRequest] Snapshot persisted`);

  // Clear worker cache
  console.log(`[acceptEditRequest] Triggering worker refresh...`);
  await triggerWorkerRsacsRefresh();
  console.log(`[acceptEditRequest] Worker refresh triggered, acceptEditRequest complete`);
}


export async function deleteAcceptedEditById(editId: string): Promise<boolean> {
  if (!isKvConfigured()) throw new Error("KV not configured");

  const existing = await readAcceptedEditsList();
  const filtered = existing.filter((item) => item.id !== editId);

  if (filtered.length === existing.length) return false;

  await kv.set(ACCEPTED_EDITS_KV_KEY, filtered);

  // Rebuild snapshot - data/build errors must propagate
  const snapshot = await buildAcceptedRsacsSnapshot(filtered);
  await persistAcceptedSnapshot(snapshot);

  // Clear worker cache
  await triggerWorkerRsacsRefresh();
  return true;
}

export async function moveAcceptedEditsToPending(editIds: string[]): Promise<AcceptedEdit[]> {
  if (!isKvConfigured()) throw new Error("KV not configured");

  const idSet = new Set(editIds.map((id) => String(id).trim()).filter(Boolean));
  if (idSet.size === 0) return [];

  const accepted = await readAcceptedEditsList();
  const moved: AcceptedEdit[] = [];
  const remaining: AcceptedEdit[] = [];

  for (const item of accepted) {
    if (idSet.has(item.id)) {
      moved.push(item);
    } else {
      remaining.push(item);
    }
  }

  if (moved.length === 0) return [];

  await kv.set(ACCEPTED_EDITS_KV_KEY, remaining);

  const pending = await readEditRequests();
  const pendingByFeedbackId = new Map(pending.map((item) => [item.feedbackId, item] as const));

  for (const item of moved) {
    const request: EditRequest = {
      id: item.feedbackId || item.id,
      feedbackId: item.feedbackId,
      createdAt: item.acceptedAt,
      selectedRowKey: item.selectedRowKey,
      serialNumber: item.serialNumber,
      rowLabel: item.rowLabel,
      reason: item.reason,
      matchRow: item.matchRow,
      updatedRow: item.updatedRow,
    };
    pendingByFeedbackId.set(request.feedbackId, request);
  }

  await kv.set(EDIT_REQUESTS_KV_KEY, Array.from(pendingByFeedbackId.values()));

  // Rebuild snapshot - data/build errors must propagate
  const snapshot = await buildAcceptedRsacsSnapshot(remaining);
  await persistAcceptedSnapshot(snapshot);
  await triggerWorkerRsacsRefresh();

  return moved;
}

// ============ SNAPSHOT ============

export async function readAcceptedRsacsSnapshot(): Promise<AcceptedRsacsSnapshot> {
  const merged = await readMergedRsacsData();
  const acceptedEdits = await readAcceptedEditsList();
  const acceptedEditsSignature = getAcceptedEditsSignature(acceptedEdits);

  const cached = cachedAcceptedRsacsSnapshot;
  if (
    cached &&
    cached.baseVersion === merged.version &&
    cached.version === acceptedEditsSignature &&
    Date.now() - cached.cachedAt < ACCEPTED_RSACS_SNAPSHOT_CACHE_TTL_MS
  ) {
    return cached.snapshot;
  }

  // Prefer snapshot from file to avoid rebuilds
  try {
    const content = await readFile(ACCEPTED_RSACS_SNAPSHOT_FILE_PATH, "utf-8");
    const parsed = JSON.parse(content);
    if (parsed && typeof parsed === "object") {
      const snapshot = parsed as Partial<AcceptedRsacsSnapshot>;
      if (snapshot.baseVersion === merged.version && snapshot.version === acceptedEditsSignature) {
        const resolvedSnapshot = snapshot as AcceptedRsacsSnapshot;
        cachedAcceptedRsacsSnapshot = {
          baseVersion: resolvedSnapshot.baseVersion,
          version: resolvedSnapshot.version,
          snapshot: resolvedSnapshot,
          cachedAt: Date.now(),
        };
        return resolvedSnapshot;
      }
    }
  } catch {
    // Fall through to rebuild
  }

  // Rebuild on-demand if stale
  const rebuiltSnapshot = await buildAcceptedRsacsSnapshot(acceptedEdits);

  try {
    await mkdir(path.dirname(ACCEPTED_RSACS_SNAPSHOT_FILE_PATH), { recursive: true });
    await writeFile(ACCEPTED_RSACS_SNAPSHOT_FILE_PATH, JSON.stringify(rebuiltSnapshot, null, 2), "utf-8");
  } catch {
    // Ignore write failures
  }

  cachedAcceptedRsacsSnapshot = {
    baseVersion: rebuiltSnapshot.baseVersion,
    version: rebuiltSnapshot.version,
    snapshot: rebuiltSnapshot,
    cachedAt: Date.now(),
  };

  return rebuiltSnapshot;
}

// ============ ROW OPERATIONS ============

function applyAcceptedEditsToRows(
  rows: Record<string, string>[],
  acceptedEdits: AcceptedEdit[]
): Record<string, string>[] {
  const editedRows = [...rows];
  const serialHeader = rows.length > 0 ? findSerialHeader(Object.keys(rows[0])) : null;
  const linkHeader = rows.length > 0 ? findLinkHeader(Object.keys(rows[0])) : null;
  const orderedEdits = [...acceptedEdits].sort((a, b) => {
    if (a.acceptedAt === b.acceptedAt) return a.id.localeCompare(b.id);
    return a.acceptedAt < b.acceptedAt ? -1 : 1;
  });

  for (const edit of orderedEdits) {
    const matchRowEntries = Object.entries(edit.matchRow).map(([key, value]) => [key, normalizeCellValue(value)] as const);
    let index = editedRows.findIndex((row) =>
      matchRowEntries.every(([key, value]) => normalizeCellValue(row[key] ?? "") === value)
    );

    if (index === -1 && linkHeader) {
      const linkNum = String(edit.matchRow["Link Number"] ?? edit.matchRow["link no"] ?? "").trim();
      if (linkNum) {
        index = editedRows.findIndex((row) => normalizeCellValue(String(row[linkHeader] ?? "")) === linkNum);
      }
    }

    if (index === -1 && serialHeader && edit.serialNumber) {
      index = editedRows.findIndex((row) =>
        normalizeCellValue(String(row[serialHeader] ?? "")) === normalizeCellValue(edit.serialNumber)
      );
    }

    if (index !== -1) {
      editedRows[index] = { ...editedRows[index], ...edit.updatedRow };
    }
  }

  return editedRows;
}

export function applyAcceptedEditsToRowsPublic(
  rows: Record<string, string>[],
  acceptedEdits: AcceptedEdit[]
): Record<string, string>[] {
  return applyAcceptedEditsToRows(rows, acceptedEdits);
}
