import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { kv } from "@vercel/kv";

export type FeedbackType = "suggestion" | "issue" | "appreciation" | "other" | "edit-request";
export type FeedbackStatus = "pending" | "accepted" | "rejected";

export type FeedbackRecord = {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  type: FeedbackType;
  message: string;
  highlighted: boolean;
  status: FeedbackStatus;
};

export type PendingEditConflict = {
  id: string;
  selectedRowKey: string;
  serialNumber: string;
  editedFields: string[];
};

export type PendingEditRequest = {
  id: string;
  createdAt: string;
  selectedRowKey: string;
  serialNumber: string;
  editedFields: string[];
  originalRow: Record<string, string>;
  updatedRow: Record<string, string>;
};

export class PendingEditConflictError extends Error {
  conflict: PendingEditConflict;

  constructor(conflict: PendingEditConflict) {
    super("Pending edit conflict");
    this.name = "PendingEditConflictError";
    this.conflict = conflict;
  }
}

export class NoFieldChangesError extends Error {
  constructor() {
    super("No field changes detected");
    this.name = "NoFieldChangesError";
  }
}

const FEEDBACK_FILE_PATH = path.join(process.cwd(), "data", "feedback-submissions.json");
const FEEDBACK_DIR_PATH = path.join(process.cwd(), "data");
const FEEDBACK_KV_KEY = "feedback-submissions";
const ALLOWED_TYPES: FeedbackType[] = ["suggestion", "issue", "appreciation", "other", "edit-request"];
const FEEDBACK_CACHE_TTL_MS = process.env.NODE_ENV === "development" ? 1500 : 5000;

let feedbackCache: FeedbackRecord[] | null = null;
let feedbackCacheTimestamp = 0;
let pendingFeedbackRead: Promise<FeedbackRecord[]> | null = null;
let feedbackCacheSource: "file" | "kv" | null = null;
let feedbackCacheFileMtimeMs = 0;

function cloneFeedbackList(list: FeedbackRecord[]): FeedbackRecord[] {
  return list.map((item) => ({ ...item }));
}

function isKvConfigured(): boolean {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

function normalizeFeedbackRecord(item: unknown): FeedbackRecord | null {
  if (!item || typeof item !== "object") {
    return null;
  }

  const raw = item as Record<string, unknown>;
  const type = String(raw.type ?? "other");
  const status = String(raw.status ?? (type === "edit-request" ? "pending" : "accepted"));

  return {
    id: String(raw.id ?? ""),
    createdAt: String(raw.createdAt ?? ""),
    name: String(raw.name ?? ""),
    email: String(raw.email ?? ""),
    type: ALLOWED_TYPES.includes(type as FeedbackType) ? (type as FeedbackType) : "other",
    message: String(raw.message ?? ""),
    highlighted: Boolean(raw.highlighted),
    status: status === "accepted" || status === "rejected" ? (status as FeedbackStatus) : "pending",
  };
}

type StructuredEditPayload = {
  selectedRowKey?: string;
  serialNumber?: string;
  linkNumber?: string;
  originalRow?: Record<string, string>;
  updatedRow?: Record<string, string>;
};

function parseStructuredPayload(message: string): StructuredEditPayload | null {
  const startMarker = "REQUEST_EDIT_PAYLOAD_START";
  const endMarker = "REQUEST_EDIT_PAYLOAD_END";
  const startIndex = message.indexOf(startMarker);
  const endIndex = message.indexOf(endMarker);

  if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
    return null;
  }

  const jsonText = message.slice(startIndex + startMarker.length, endIndex).trim();

  try {
    const parsed = JSON.parse(jsonText) as StructuredEditPayload;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function parseRowSection(sectionText: string): Record<string, string> {
  const rows: Record<string, string> = {};
  const lines = sectionText.split(/\r?\n/);

  for (const line of lines) {
    const match = line.match(/^\s*-\s*(.+?):\s*(.*)\s*$/);
    if (!match) continue;
    rows[match[1].trim()] = match[2].trim();
  }

  return rows;
}

function parseLegacyEditPayload(message: string): StructuredEditPayload | null {
  const selectedRowMatch = message.match(/Selected Row:\s*([^\n]+)/i);
  const serialMatch = message.match(/Serial Number:\s*([^\n]+)/i);
  const originalSectionMatch = message.match(/Original row:\s*([\s\S]*?)\n\s*Requested updated row:/i);
  const updatedSectionMatch = message.match(/Requested updated row:\s*([\s\S]*?)(\n\s*Reason:|$)/i);

  const originalRow = originalSectionMatch ? parseRowSection(originalSectionMatch[1]) : {};
  const updatedRow = updatedSectionMatch ? parseRowSection(updatedSectionMatch[1]) : {};

  if (
    !selectedRowMatch &&
    !serialMatch &&
    Object.keys(originalRow).length === 0 &&
    Object.keys(updatedRow).length === 0
  ) {
    return null;
  }

  return {
    selectedRowKey: selectedRowMatch?.[1]?.trim() ?? "",
    serialNumber: serialMatch?.[1]?.trim() ?? "",
    originalRow,
    updatedRow,
  };
}

function parseAnyEditPayload(message: string): StructuredEditPayload | null {
  return parseStructuredPayload(message) ?? parseLegacyEditPayload(message);
}

function normalizeCell(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function getEditedFieldSet(payload: StructuredEditPayload): Set<string> {
  const originalRow = payload.originalRow ?? {};
  const updatedRow = payload.updatedRow ?? {};
  const keys = new Set([...Object.keys(originalRow), ...Object.keys(updatedRow)]);
  const editedFields = new Set<string>();

  for (const key of keys) {
    const original = normalizeCell(String(originalRow[key] ?? ""));
    const updated = normalizeCell(String(updatedRow[key] ?? ""));
    if (original !== updated) {
      editedFields.add(key);
    }
  }

  return editedFields;
}

function getChangedFieldsComparedToBaseline(
  incoming: StructuredEditPayload,
  baselineRow: Record<string, string>
): Set<string> {
  const incomingUpdatedRow = incoming.updatedRow ?? {};
  const keys = new Set([...Object.keys(baselineRow), ...Object.keys(incomingUpdatedRow)]);
  const changedFields = new Set<string>();

  for (const key of keys) {
    const baselineValue = normalizeCell(String(baselineRow[key] ?? ""));
    const incomingValue = normalizeCell(String(incomingUpdatedRow[key] ?? ""));

    if (baselineValue !== incomingValue) {
      changedFields.add(key);
    }
  }

  return changedFields;
}

function isSamePendingRow(a: StructuredEditPayload, b: StructuredEditPayload): boolean {
  const getLinkNumber = (payload: StructuredEditPayload): string => {
    const explicit = String(payload.linkNumber ?? "").trim();
    if (explicit) return normalizeCell(explicit);

    const row = payload.updatedRow ?? payload.originalRow ?? {};
    for (const [header, value] of Object.entries(row)) {
      const normalizedHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (normalizedHeader === "linkno" || normalizedHeader === "linknumber" || normalizedHeader === "link") {
        return normalizeCell(String(value ?? ""));
      }
    }
    return "";
  };

  const aLink = getLinkNumber(a);
  const bLink = getLinkNumber(b);
  if (aLink && bLink) return aLink === bLink;

  const aRowKey = String(a.selectedRowKey ?? "").trim();
  const bRowKey = String(b.selectedRowKey ?? "").trim();
  const aSerial = String(a.serialNumber ?? "").trim();
  const bSerial = String(b.serialNumber ?? "").trim();

  const sameRowByKey = aRowKey !== "" && bRowKey !== "" && aRowKey === bRowKey;
  const sameRowBySerial = aSerial !== "" && bSerial !== "" && aSerial === bSerial;

  return sameRowByKey || sameRowBySerial;
}

function findPendingPayloadForSameRow(
  existing: FeedbackRecord[],
  incomingPayload: StructuredEditPayload
): StructuredEditPayload | null {
  for (const item of existing) {
    if (item.type !== "edit-request" || item.status !== "pending") {
      continue;
    }

    const currentPayload = parseAnyEditPayload(item.message);
    if (currentPayload && isSamePendingRow(incomingPayload, currentPayload)) {
      return currentPayload;
    }
  }

  return null;
}

export async function getPendingEditRequestForRow(params: {
  selectedRowKey?: string;
  serialNumber?: string;
  linkNumber?: string;
}): Promise<PendingEditRequest | null> {
  const existing = await readFeedbackList({ forceFresh: true });
  const rowKey = String(params.selectedRowKey ?? "").trim();
  const serialNumber = String(params.serialNumber ?? "").trim();
  const linkNumber = normalizeCell(String(params.linkNumber ?? ""));

  for (const item of existing) {
    if (item.type !== "edit-request" || item.status !== "pending") {
      continue;
    }

    const payload = parseAnyEditPayload(item.message);
    if (!payload) {
      continue;
    }

    const editedFieldSet = getEditedFieldSet(payload);

    // Ignore pending entries that do not actually change any field.
    // These can exist transiently until admin inbox purge runs.
    if (editedFieldSet.size === 0) {
      continue;
    }

    const payloadRowKey = String(payload.selectedRowKey ?? "").trim();
    const payloadSerialNumber = String(payload.serialNumber ?? "").trim();
    const payloadLinkNumber =
      String(payload.linkNumber ?? "").trim() ||
      Object.entries(payload.originalRow ?? {}).find(([header]) => {
        const normalizedHeader = header.toLowerCase().replace(/[^a-z0-9]/g, "");
        return normalizedHeader === "linkno" || normalizedHeader === "linknumber" || normalizedHeader === "link";
      })?.[1]?.trim() ||
      "";

    // Link number uniquely identifies a person. Prefer it over row index or serial.
    if (linkNumber !== "") {
      if (normalizeCell(payloadLinkNumber) !== normalizeCell(linkNumber)) {
        continue;
      }
    } else if (rowKey !== "") {
      if (payloadRowKey !== rowKey) {
        continue;
      }
    } else if (serialNumber !== "") {
      if (payloadSerialNumber !== serialNumber) {
        continue;
      }
    } else {
      continue;
    }

    return {
      id: item.id,
      createdAt: item.createdAt,
      selectedRowKey: String(payload.selectedRowKey ?? "").trim(),
      serialNumber: String(payload.serialNumber ?? "").trim(),
      editedFields: Array.from(editedFieldSet),
      originalRow: payload.originalRow ?? {},
      updatedRow: payload.updatedRow ?? {},
    };
  }

  return null;
}

function isNoOpEditRequestRecord(item: FeedbackRecord): boolean {
  if (item.type !== "edit-request") {
    return false;
  }

  const payload = parseAnyEditPayload(item.message);
  if (!payload) {
    return false;
  }

  const keys = new Set([
    ...Object.keys(payload.originalRow ?? {}),
    ...Object.keys(payload.updatedRow ?? {}),
  ]);

  if (keys.size === 0) {
    return false;
  }

  return getEditedFieldSet(payload).size === 0;
}

export async function readFeedbackList(options?: {
  forceFresh?: boolean;
}): Promise<FeedbackRecord[]> {
  const forceFresh = options?.forceFresh ?? false;

  const now = Date.now();

  if (!forceFresh && feedbackCache && now - feedbackCacheTimestamp < FEEDBACK_CACHE_TTL_MS) {
    return cloneFeedbackList(feedbackCache);
  }

  if (!isKvConfigured()) {
    try {
      const fileStats = await stat(FEEDBACK_FILE_PATH);
      if (
        !forceFresh &&
        feedbackCache &&
        feedbackCacheSource === "file" &&
        feedbackCacheFileMtimeMs === fileStats.mtimeMs
      ) {
        return cloneFeedbackList(feedbackCache);
      }
    } catch {
      // Fall back to regular read path.
    }
  }

  if (!forceFresh && pendingFeedbackRead) {
    const cached = await pendingFeedbackRead;
    return cloneFeedbackList(cached);
  }

  pendingFeedbackRead = (async () => {
    if (isKvConfigured()) {
      try {
        const parsed = await kv.get<unknown>(FEEDBACK_KV_KEY);
        if (Array.isArray(parsed)) {
          return parsed
            .map((item) => normalizeFeedbackRecord(item))
            .filter((item): item is FeedbackRecord => item !== null)
            .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
        }
      } catch {
        // Fall through to local file fallback.
      }
    }

    try {
      const fileStats = await stat(FEEDBACK_FILE_PATH);
      const raw = await readFile(FEEDBACK_FILE_PATH, "utf-8");
      const parsed = JSON.parse(raw);

      if (!Array.isArray(parsed)) {
        feedbackCacheFileMtimeMs = fileStats.mtimeMs;
        return [];
      }

      const list = parsed
        .map((item) => normalizeFeedbackRecord(item))
        .filter((item): item is FeedbackRecord => item !== null)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      feedbackCacheFileMtimeMs = fileStats.mtimeMs;
      return list;
    } catch {
      return [];
    }
  })();

  try {
    const list = await pendingFeedbackRead;
    feedbackCache = list;
    feedbackCacheTimestamp = Date.now();
    feedbackCacheSource = isKvConfigured() ? "kv" : "file";
    return cloneFeedbackList(list);
  } finally {
    pendingFeedbackRead = null;
  }
}

export async function writeFeedbackList(list: FeedbackRecord[]): Promise<void> {
  if (isKvConfigured()) {
    await kv.set(FEEDBACK_KV_KEY, list);
    feedbackCache = cloneFeedbackList(list);
    feedbackCacheTimestamp = Date.now();
    feedbackCacheSource = "kv";
    feedbackCacheFileMtimeMs = 0;
    return;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "Feedback storage is not configured on Vercel. Add a Redis/KV integration and KV_* env vars."
    );
  }

  await mkdir(FEEDBACK_DIR_PATH, { recursive: true });
  await writeFile(FEEDBACK_FILE_PATH, JSON.stringify(list, null, 2), "utf-8");
  const fileStats = await stat(FEEDBACK_FILE_PATH);
  feedbackCache = cloneFeedbackList(list);
  feedbackCacheTimestamp = Date.now();
  feedbackCacheSource = "file";
  feedbackCacheFileMtimeMs = fileStats.mtimeMs;
}

export async function addFeedbackRecord(
  record: Omit<FeedbackRecord, "highlighted">,
  options?: { replacePendingConflict?: boolean }
): Promise<void> {
  const existing = await readFeedbackList();

  if (record.type !== "edit-request") {
    existing.push({ ...record, highlighted: false });
    await writeFeedbackList(existing);
    return;
  }

  const incomingPayload = parseAnyEditPayload(record.message);

  const pendingPayloadForSameRow = incomingPayload
    ? findPendingPayloadForSameRow(existing, incomingPayload)
    : null;

  const baselineRow = pendingPayloadForSameRow?.updatedRow ?? incomingPayload?.originalRow ?? {};
  const changedFieldsAgainstBaseline = incomingPayload
    ? getChangedFieldsComparedToBaseline(incomingPayload, baselineRow)
    : new Set<string>();

  if (incomingPayload && changedFieldsAgainstBaseline.size === 0) {
    throw new NoFieldChangesError();
  }

  if (pendingPayloadForSameRow && !options?.replacePendingConflict) {
    const pendingFields = getEditedFieldSet(pendingPayloadForSameRow);
    const editedFields =
      pendingFields.size > 0
        ? Array.from(pendingFields)
        : changedFieldsAgainstBaseline.size > 0
          ? Array.from(changedFieldsAgainstBaseline)
          : ["Unknown field"];

    const conflictItem = existing.find((item) => {
      if (item.type !== "edit-request" || item.status !== "pending") {
        return false;
      }

      const currentPayload = parseAnyEditPayload(item.message);
      return Boolean(currentPayload && isSamePendingRow(pendingPayloadForSameRow, currentPayload));
    });

    throw new PendingEditConflictError({
      id: conflictItem?.id ?? "",
      selectedRowKey: String(pendingPayloadForSameRow.selectedRowKey ?? "").trim(),
      serialNumber: String(pendingPayloadForSameRow.serialNumber ?? "").trim(),
      editedFields,
    });
  }

  const filtered = existing.filter((item) => {
    if (item.type !== "edit-request" || item.status !== "pending") {
      return true;
    }

    const currentPayload = parseAnyEditPayload(item.message);
    if (!incomingPayload || !currentPayload) {
      return true;
    }

    if (options?.replacePendingConflict) {
      return !isSamePendingRow(incomingPayload, currentPayload);
    }

    return true;
  });

  filtered.push({ ...record, highlighted: false });
  await writeFeedbackList(filtered);
}

export async function purgeNoOpEditRequests(): Promise<number> {
  const existing = await readFeedbackList();
  const filtered = existing.filter((item) => !isNoOpEditRequestRecord(item));

  if (filtered.length === existing.length) {
    return 0;
  }

  await writeFeedbackList(filtered);
  return existing.length - filtered.length;
}

export async function deleteFeedbackById(id: string): Promise<boolean> {
  const existing = await readFeedbackList({ forceFresh: true });
  const filtered = existing.filter((item) => item.id !== id);

  if (filtered.length === existing.length) {
    return false;
  }

  await writeFeedbackList(filtered);
  return true;
}

export async function toggleFeedbackHighlightById(id: string): Promise<boolean> {
  const existing = await readFeedbackList({ forceFresh: true });
  let changed = false;

  const updated = existing.map((item) => {
    if (item.id !== id) {
      return item;
    }

    changed = true;
    return {
      ...item,
      highlighted: !item.highlighted,
    };
  });

  if (!changed) {
    return false;
  }

  await writeFeedbackList(updated);
  return true;
}

export async function setFeedbackStatusById(
  id: string,
  status: FeedbackStatus
): Promise<boolean> {
  const existing = await readFeedbackList({ forceFresh: true });
  let changed = false;

  const updated = existing.map((item) => {
    if (item.id !== id) {
      return item;
    }

    changed = true;
    return {
      ...item,
      status,
    };
  });

  if (!changed) {
    return false;
  }

  await writeFeedbackList(updated);
  return true;
}
