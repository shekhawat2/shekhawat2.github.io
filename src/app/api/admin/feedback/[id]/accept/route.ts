import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readFeedbackList, writeFeedbackList } from "@/lib/feedback-store";
import { acceptAcceptedEditRecord, type AcceptedEditRecord } from "@/lib/accepted-edits-store";

type StructuredEditPayload = {
  selectedRowKey?: string;
  serialNumber?: string;
  rowLabel?: string;
  reason?: string;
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

  const jsonText = message
    .slice(startIndex + startMarker.length, endIndex)
    .trim();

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

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }

  const { id } = await params;
  const feedbackItems = await readFeedbackList();
  const item = feedbackItems.find((entry) => entry.id === id);

  if (item?.type === "edit-request") {
    const payload = parseStructuredPayload(item.message);

    if (payload?.originalRow && payload?.updatedRow) {
      const recordId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const record: AcceptedEditRecord = {
        id: recordId,
        feedbackId: id,
        acceptedAt: new Date().toISOString(),
        selectedRowKey: String(payload.selectedRowKey ?? ""),
        serialNumber: String(payload.serialNumber ?? ""),
        rowLabel: String(payload.rowLabel ?? ""),
        reason: String(payload.reason ?? item.message),
        matchRow: payload.originalRow,
        updatedRow: payload.updatedRow,
      };

      // One-click accept: store the accepted edit and make it live immediately
      await acceptAcceptedEditRecord(record);
    }
  }

  const updatedFeedbackItems = feedbackItems.map((entry) =>
    entry.id === id
      ? {
          ...entry,
          status: "accepted" as const,
        }
      : entry
  );

  await writeFeedbackList(updatedFeedbackItems);

  return NextResponse.redirect(new URL("/admin/feedback", req.url));
}
