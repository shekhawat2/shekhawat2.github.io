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
};

const ACCEPTED_EDITS_FILE_PATH = path.join(process.cwd(), "data", "accepted-edits.json");
const ACCEPTED_EDITS_DIR_PATH = path.join(process.cwd(), "data");
const ACCEPTED_EDITS_KV_KEY = "accepted-edit-requests";

function isKvConfigured(): boolean {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

function normalizeCellValue(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getRowIdentity(record: AcceptedEditRecord): string {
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

  const serialNumber = normalizeCellValue(String(record.serialNumber ?? ""));
  if (!serialNumber) {
    return null;
  }

  const serialHeader =
    merged.headers.find((header) => {
      const normalized = normalizeHeader(header);
      return normalized === "sno" || normalized === "serialno" || normalized === "srno";
    }) ?? merged.headers[0];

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

function normalizeRecord(item: unknown): AcceptedEditRecord | null {
  if (!item || typeof item !== "object") {
    return null;
  }

  const raw = item as Record<string, unknown>;

  return {
    id: String(raw.id ?? ""),
    feedbackId: String(raw.feedbackId ?? ""),
    acceptedAt: String(raw.acceptedAt ?? ""),
    selectedRowKey: String(raw.selectedRowKey ?? ""),
    serialNumber: String(raw.serialNumber ?? ""),
    rowLabel: String(raw.rowLabel ?? ""),
    reason: String(raw.reason ?? ""),
    matchRow: typeof raw.matchRow === "object" && raw.matchRow !== null ? (raw.matchRow as Record<string, string>) : {},
    updatedRow: typeof raw.updatedRow === "object" && raw.updatedRow !== null ? (raw.updatedRow as Record<string, string>) : {},
  };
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

  try {
    const raw = await readFile(ACCEPTED_EDITS_FILE_PATH, "utf-8");
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return normalizeAcceptedEditsList(
      parsed
      .map((item) => normalizeRecord(item))
      .filter((item): item is AcceptedEditRecord => item !== null)
    );
  } catch {
    return [];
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

  await mkdir(ACCEPTED_EDITS_DIR_PATH, { recursive: true });
  await writeFile(ACCEPTED_EDITS_FILE_PATH, JSON.stringify(list, null, 2), "utf-8");
}

export async function addAcceptedEditRecord(record: AcceptedEditRecord): Promise<void> {
  const existing = await readAcceptedEditsList();
  const identity = getRowIdentity(record);
  const filtered = existing.filter((item) => getRowIdentity(item) !== identity);
  const originalRsasRow = await findOriginalRsasRow(record);

  if (!isNoOpAcceptedEdit(record, originalRsasRow ?? undefined)) {
    filtered.push({
      ...record,
      matchRow: originalRsasRow ?? record.matchRow,
    });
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

export function applyAcceptedEditsToRows(
  rows: Record<string, string>[],
  acceptedEdits: AcceptedEditRecord[]
): Record<string, string>[] {
  const editedRows = [...rows];

  for (const edit of acceptedEdits) {
    const matchRowEntries = Object.entries(edit.matchRow).map(([key, value]) => [key, normalizeCellValue(value)] as const);

    const index = editedRows.findIndex((row) => {
      return matchRowEntries.every(([key, value]) => normalizeCellValue(row[key] ?? "") === value);
    });

    if (index === -1) continue;

    editedRows[index] = {
      ...editedRows[index],
      ...edit.updatedRow,
    };
  }

  return editedRows;
}