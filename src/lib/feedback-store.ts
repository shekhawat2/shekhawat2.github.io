import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type FeedbackType = "suggestion" | "issue" | "appreciation" | "other";

export type FeedbackRecord = {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  type: FeedbackType;
  message: string;
  highlighted: boolean;
};

const FEEDBACK_FILE_PATH = path.join(process.cwd(), "data", "feedback-submissions.json");
const FEEDBACK_DIR_PATH = path.join(process.cwd(), "data");
const ALLOWED_TYPES: FeedbackType[] = ["suggestion", "issue", "appreciation", "other"];

function normalizeFeedbackRecord(item: unknown): FeedbackRecord | null {
  if (!item || typeof item !== "object") {
    return null;
  }

  const raw = item as Record<string, unknown>;
  const type = String(raw.type ?? "other");

  return {
    id: String(raw.id ?? ""),
    createdAt: String(raw.createdAt ?? ""),
    name: String(raw.name ?? ""),
    email: String(raw.email ?? ""),
    type: ALLOWED_TYPES.includes(type as FeedbackType) ? (type as FeedbackType) : "other",
    message: String(raw.message ?? ""),
    highlighted: Boolean(raw.highlighted),
  };
}

export async function readFeedbackList(): Promise<FeedbackRecord[]> {
  try {
    const raw = await readFile(FEEDBACK_FILE_PATH, "utf-8");
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .map((item) => normalizeFeedbackRecord(item))
      .filter((item): item is FeedbackRecord => item !== null)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  } catch {
    return [];
  }
}

export async function writeFeedbackList(list: FeedbackRecord[]): Promise<void> {
  await mkdir(FEEDBACK_DIR_PATH, { recursive: true });
  await writeFile(FEEDBACK_FILE_PATH, JSON.stringify(list, null, 2), "utf-8");
}

export async function addFeedbackRecord(
  record: Omit<FeedbackRecord, "highlighted">
): Promise<void> {
  const existing = await readFeedbackList();
  existing.push({ ...record, highlighted: false });
  await writeFeedbackList(existing);
}

export async function deleteFeedbackById(id: string): Promise<boolean> {
  const existing = await readFeedbackList();
  const filtered = existing.filter((item) => item.id !== id);

  if (filtered.length === existing.length) {
    return false;
  }

  await writeFeedbackList(filtered);
  return true;
}

export async function toggleFeedbackHighlightById(id: string): Promise<boolean> {
  const existing = await readFeedbackList();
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
