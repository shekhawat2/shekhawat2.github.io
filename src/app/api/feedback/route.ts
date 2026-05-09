import { NextResponse } from "next/server";
import {
  addFeedbackRecord,
  NoFieldChangesError,
  PendingEditConflictError,
  type FeedbackType,
} from "@/lib/feedback-store";
import { addEditRequest, type EditRequest } from "@/lib/accepted-edits-store";

type FeedbackPayload = {
  name?: string;
  email?: string;
  type?: FeedbackType;
  message?: string;
  website?: string;
  replacePrevious?: boolean;
};

type StructuredEditPayload = {
  selectedRowKey?: string;
  serialNumber?: string;
  rowLabel?: string;
  reason?: string;
  originalRow?: Record<string, string>;
  updatedRow?: Record<string, string>;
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

  console.log(`[feedback] Creating record id=${record.id}, type=${type}, status=${record.status}`);

  try {
    await addFeedbackRecord(record, {
      replacePendingConflict: Boolean(payload.replacePrevious),
    });
    console.log(`[feedback] Record added to feedback-submissions KV`);

    if (type === "edit-request") {
      console.log(`[feedback] Processing edit-request, parsing payload from message...`);
      const structuredPayload = parseStructuredPayload(message);
      console.log(`[feedback] Parsed payload: has originalRow=${!!structuredPayload?.originalRow}, has updatedRow=${!!structuredPayload?.updatedRow}`);

      if (structuredPayload?.originalRow && structuredPayload?.updatedRow) {
        const editRequest: EditRequest = {
          id: record.id,
          feedbackId: record.id,
          createdAt: record.createdAt,
          selectedRowKey: String(structuredPayload.selectedRowKey ?? ""),
          serialNumber: String(structuredPayload.serialNumber ?? ""),
          rowLabel: String(structuredPayload.rowLabel ?? ""),
          reason: String(structuredPayload.reason ?? message),
          matchRow: structuredPayload.originalRow,
          updatedRow: structuredPayload.updatedRow,
        };

        console.log(`[feedback] Calling addEditRequest with id=${editRequest.id}`);
        await addEditRequest(editRequest);
        console.log(`[feedback] Edit request added to edit-requests KV`);
      } else {
        console.log(`[feedback] Payload missing originalRow or updatedRow, NOT adding to edit-requests KV`);
      }
    }
  } catch (error) {
    console.error(`[feedback] ERROR:`, error);
    if (error instanceof NoFieldChangesError) {
      return NextResponse.json(
        {
          error:
            "No field changes detected. Please change at least one value compared to current or pending edit request.",
        },
        { status: 400 }
      );
    }

    if (error instanceof PendingEditConflictError) {
      return NextResponse.json(
        {
          error:
            "A pending edit request already exists for the same field. Select replace to submit the newest one.",
          previousEditedFields: error.conflict.editedFields,
          previousRequestId: error.conflict.id,
          selectedRowKey: error.conflict.selectedRowKey,
          serialNumber: error.conflict.serialNumber,
        },
        { status: 409 }
      );
    }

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

