import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readFeedbackList, writeFeedbackList } from "@/lib/feedback-store";
import { acceptEditRequest, readEditRequests, type EditRequest } from "@/lib/accepted-edits-store";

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
  const rowLabelMatch = message.match(/Row Label:\s*([^\n]+)/i);
  const reasonMatch = message.match(/Reason:\s*([\s\S]*?)$/i);
  const originalSectionMatch = message.match(/Original row:\s*([\s\S]*?)\n\s*Requested updated row:/i);
  const updatedSectionMatch = message.match(/Requested updated row:\s*([\s\S]*?)(\n\s*Reason:|$)/i);

  const originalRow = originalSectionMatch ? parseRowSection(originalSectionMatch[1]) : {};
  const updatedRow = updatedSectionMatch ? parseRowSection(updatedSectionMatch[1]) : {};

  if (
    !selectedRowMatch &&
    !serialMatch &&
    !rowLabelMatch &&
    Object.keys(originalRow).length === 0 &&
    Object.keys(updatedRow).length === 0
  ) {
    return null;
  }

  return {
    selectedRowKey: selectedRowMatch?.[1]?.trim() ?? "",
    serialNumber: serialMatch?.[1]?.trim() ?? "",
    rowLabel: rowLabelMatch?.[1]?.trim() ?? "",
    reason: reasonMatch?.[1]?.trim() ?? "",
    originalRow,
    updatedRow,
  };
}

function parseAnyEditPayload(message: string): StructuredEditPayload | null {
  return parseStructuredPayload(message) ?? parseLegacyEditPayload(message);
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authenticated = await isAdminAuthenticated();

    if (!authenticated) {
      return NextResponse.redirect(new URL("/admin/login", req.url));
    }

    const { id } = await params;
    const feedbackItems = await readFeedbackList();
    const item = feedbackItems.find((entry) => entry.id === id);

    console.log(`[accept] Processing item ${id}, type=${item?.type}, status=${item?.status}`);

    if (item?.type === "edit-request") {
      console.log(`[accept] Item is edit-request, attempting to accept...`);
      const mirroredRequests = await readEditRequests();
      console.log(`[accept] Found ${mirroredRequests.length} mirrored requests in KV`);
      const mirrored = mirroredRequests.find((request) => request.feedbackId === id || request.id === id);

      // Prefer mirrored KV request because it is canonical and avoids payload parsing drift.
      if (mirrored) {
        console.log(`[accept] Using mirrored request from KV`);
        await acceptEditRequest(mirrored);
      } else {
        console.log(`[accept] No mirrored request, parsing from message`);
        const payload = parseAnyEditPayload(item.message);
        console.log(`[accept] Parsed payload: originalRow keys=${Object.keys(payload?.originalRow ?? {}).length}, updatedRow keys=${Object.keys(payload?.updatedRow ?? {}).length}`);

        if (!payload?.originalRow || !payload?.updatedRow) {
          console.log(`[accept] Payload invalid, returning 400`);
          return NextResponse.json(
            {
              error: "Could not parse edit payload for this request. It was not accepted.",
            },
            { status: 400 }
          );
        }

        const request: EditRequest = {
          id,
          feedbackId: id,
          createdAt: item.createdAt || new Date().toISOString(),
          selectedRowKey: String(payload.selectedRowKey ?? ""),
          serialNumber: String(payload.serialNumber ?? ""),
          rowLabel: String(payload.rowLabel ?? ""),
          reason: String(payload.reason ?? item.message),
          matchRow: payload.originalRow,
          updatedRow: payload.updatedRow,
        };

        console.log(`[accept] Calling acceptEditRequest with request ${request.id}`);
        await acceptEditRequest(request);
        console.log(`[accept] acceptEditRequest completed successfully`);
      }
    } else {
      console.log(`[accept] Item type is NOT edit-request (type=${item?.type}), skipping acceptEditRequest`);
    }

    console.log(`[accept] Updating feedback status to accepted`);
    const updatedFeedbackItems = feedbackItems.map((entry) =>
      entry.id === id
        ? {
            ...entry,
            status: "accepted" as const,
          }
        : entry
    );

    await writeFeedbackList(updatedFeedbackItems);
    console.log(`[accept] Feedback status updated`);

    revalidatePath("/admin/feedback/accepted");
    revalidatePath("/articles/sas-list");
    revalidatePath("/articles/sas-list/request-edit");
    revalidatePath("/api/rsacs/rows");

    console.log(`[accept] Paths revalidated, redirecting`);
    return NextResponse.redirect(new URL("/admin/feedback", req.url));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to accept edit request";
    console.error(`[accept] ERROR: ${message}`, error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
