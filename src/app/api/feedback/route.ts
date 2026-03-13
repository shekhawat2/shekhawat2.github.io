import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

type FeedbackType = "suggestion" | "issue" | "appreciation" | "other";

type FeedbackPayload = {
  name?: string;
  email?: string;
  type?: FeedbackType;
  message?: string;
  website?: string;
};

type FeedbackRecord = {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  type: FeedbackType;
  message: string;
};

const ALLOWED_TYPES: FeedbackType[] = ["suggestion", "issue", "appreciation", "other"];

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function isValidEmail(email: string): boolean {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function readFeedbackList(filePath: string): Promise<FeedbackRecord[]> {
  try {
    const raw = await readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function POST(req: Request) {
  let payload: FeedbackPayload;

  try {
    payload = (await req.json()) as FeedbackPayload;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  // Honeypot field. Bots often fill hidden fields.
  if (cleanText(payload.website, 100).length > 0) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const name = cleanText(payload.name, 120);
  const email = cleanText(payload.email, 160).toLowerCase();
  const type = ALLOWED_TYPES.includes(payload.type as FeedbackType)
    ? (payload.type as FeedbackType)
    : "suggestion";
  const message = cleanText(payload.message, 4000);

  if (message.length < 5) {
    return NextResponse.json({ error: "Please enter a valid message." }, { status: 400 });
  }

  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  const record: FeedbackRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    name,
    email,
    type,
    message,
  };

  const dataDir = path.join(process.cwd(), "data");
  const filePath = path.join(dataDir, "feedback-submissions.json");

  await mkdir(dataDir, { recursive: true });
  const existing = await readFeedbackList(filePath);
  existing.push(record);
  await writeFile(filePath, JSON.stringify(existing, null, 2), "utf-8");

  return NextResponse.json({ ok: true }, { status: 201 });
}
