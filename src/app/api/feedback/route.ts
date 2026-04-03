import { NextResponse } from "next/server";
import { addFeedbackRecord, type FeedbackType } from "@/lib/feedback-store";

type FeedbackPayload = {
  name?: string;
  email?: string;
  type?: FeedbackType;
  message?: string;
  website?: string;
};

const ALLOWED_TYPES: FeedbackType[] = ["suggestion", "issue", "appreciation", "other", "edit-request"];

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function isValidEmail(email: string): boolean {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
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

  const record = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    name,
    email,
    type,
    message,
    status: type === "edit-request" ? "pending" as const : "accepted" as const,
  };

  try {
    await addFeedbackRecord(record);
  } catch {
    return NextResponse.json(
      {
        error:
          "Feedback storage is not configured for production yet. Please contact admin.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
