import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { kv } from "@vercel/kv";

export type AcceptedEditRecord = {
  id: string;
  feedbackId: string;
  acceptedAt: string;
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

function normalizeRecord(item: unknown): AcceptedEditRecord | null {
  if (!item || typeof item !== "object") {
    return null;
  }

  const raw = item as Record<string, unknown>;

  return {
    id: String(raw.id ?? ""),
    feedbackId: String(raw.feedbackId ?? ""),
    acceptedAt: String(raw.acceptedAt ?? ""),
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

      return parsed
        .map((item) => normalizeRecord(item))
        .filter((item): item is AcceptedEditRecord => item !== null)
        .sort((a, b) => (a.acceptedAt < b.acceptedAt ? 1 : -1));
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

    return parsed
      .map((item) => normalizeRecord(item))
      .filter((item): item is AcceptedEditRecord => item !== null)
      .sort((a, b) => (a.acceptedAt < b.acceptedAt ? 1 : -1));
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
  existing.push(record);
  await writeAcceptedEditsList(existing);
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