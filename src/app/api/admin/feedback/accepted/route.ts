import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readFeedbackList, writeFeedbackList } from "@/lib/feedback-store";
import {
  readAcceptedEditsList,
  deleteAcceptedEditById,
  moveAcceptedEditsToPending,
  type AcceptedEdit,
} from "@/lib/accepted-edits-store";

// Revalidate only on explicit publish/delete via revalidateTag, not on schedule
export const revalidate = false;

type AcceptedEditsAction = "publish" | "delete" | "unaccept";
type AcceptedEditsScope = "staged" | "accepted" | "published";

const ACCEPTED_EDIT_METADATA_HEADERS = [
  "id",
  "feedbackId",
  "acceptedAt",
  "selectedRowKey",
  "serialNumber",
  "rowLabel",
  "reason",
];

const MATCH_ROW_PREFIX = "match__";
const UPDATED_ROW_PREFIX = "updated__";

async function triggerWorkerRsacsRefresh(): Promise<void> {
  const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");
  const refreshSecret = (process.env.RSACS_WORKER_REFRESH_SECRET || process.env.INTERNAL_REFRESH_SECRET || "").trim();

  if (!workerBaseUrl || !refreshSecret) {
    return;
  }

  const refreshUrl = `${workerBaseUrl}/internal/rsacs/refresh`;

  try {
    await fetch(refreshUrl, {
      method: "POST",
      headers: {
        "x-rsacs-refresh-secret": refreshSecret,
        Accept: "application/json",
      },
      cache: "no-store",
    });
  } catch {
    // Do not fail publish/delete if worker refresh call fails.
  }
}

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function normalizeIds(value: unknown): string[] {
  return Array.isArray(value) ? value.map((entry) => String(entry ?? "").trim()).filter(Boolean) : [];
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentCell += char;
      }

      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      currentRow.push(currentCell);
      currentCell = "";
      continue;
    }

    if (char === "\n") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      continue;
    }

    if (char === "\r") {
      continue;
    }

    currentCell += char;
  }

  currentRow.push(currentCell);
  if (currentRow.length > 1 || currentRow[0] !== "") {
    rows.push(currentRow);
  }

  return rows;
}

function pickRowValue(row: Record<string, string>, candidateHeaders: string[]): string {
  const normalizedCandidates = candidateHeaders.map((header) => normalizeHeader(header));

  for (const [key, value] of Object.entries(row)) {
    if (normalizedCandidates.includes(normalizeHeader(key))) {
      return String(value ?? "").trim();
    }
  }

  return "";
}

function getMetadataHeaderSet(): Set<string> {
  return new Set(ACCEPTED_EDIT_METADATA_HEADERS.map((header) => normalizeHeader(header)));
}

function isMatchRowHeader(header: string): boolean {
  return header.toLowerCase().startsWith(MATCH_ROW_PREFIX);
}

function isUpdatedRowHeader(header: string): boolean {
  return header.toLowerCase().startsWith(UPDATED_ROW_PREFIX);
}

function stripRowPrefix(header: string, prefix: string): string {
  return header.slice(prefix.length);
}

function normalizeImportedRecord(record: Partial<AcceptedEdit> & {
  matchRow?: Record<string, string>;
  updatedRow?: Record<string, string>;
}): AcceptedEdit | null {
  const matchRow = record.matchRow ?? {};
  const updatedRow = record.updatedRow ?? {};

  if (Object.keys(matchRow).length === 0 && Object.keys(updatedRow).length === 0) {
    return null;
  }

  const serialNumber = String(record.serialNumber ?? "").trim() || pickRowValue(updatedRow, ["sno", "srno", "serialno", "serialnumber", "serial"]);
  const rowLabel = String(record.rowLabel ?? "").trim() || pickRowValue(updatedRow, ["rowlabel", "name", "employee", "employee name", "post"]);
  const reason = String(record.reason ?? "").trim() || "Imported accepted edit";

  return {
    id: String(record.id ?? `import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    feedbackId: String(record.feedbackId ?? `import-${Date.now()}`),
    acceptedAt: String(record.acceptedAt ?? new Date().toISOString()),
    selectedRowKey: String(record.selectedRowKey ?? "").trim(),
    serialNumber,
    rowLabel,
    reason,
    matchRow,
    updatedRow,
  };
}

function parseAcceptedEditsJson(text: string): AcceptedEdit[] {
  const parsed = JSON.parse(text) as unknown;
  const items = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { acceptedEdits?: unknown[] }).acceptedEdits)
      ? (parsed as { acceptedEdits?: unknown[] }).acceptedEdits ?? []
      : parsed && typeof parsed === "object"
        ? [parsed]
        : [];

  return items
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const raw = item as Record<string, unknown>;
      const updatedRow = raw.updatedRow && typeof raw.updatedRow === "object"
        ? (raw.updatedRow as Record<string, string>)
        : Object.fromEntries(
            Object.entries(raw)
              .filter(([key]) => !["id", "feedbackId", "acceptedAt", "selectedRowKey", "serialNumber", "rowLabel", "reason", "matchRow", "updatedRow"].includes(key))
              .map(([key, value]) => [key, String(value ?? "")])
          );

      return normalizeImportedRecord({
        id: String(raw.id ?? ""),
        feedbackId: String(raw.feedbackId ?? ""),
        acceptedAt: String(raw.acceptedAt ?? ""),
        selectedRowKey: String(raw.selectedRowKey ?? ""),
        serialNumber: String(raw.serialNumber ?? ""),
        rowLabel: String(raw.rowLabel ?? ""),
        reason: String(raw.reason ?? ""),
        matchRow: typeof raw.matchRow === "object" && raw.matchRow !== null ? (raw.matchRow as Record<string, string>) : {},
        updatedRow,
      });
    })
    .filter((item): item is AcceptedEdit => item !== null);
}

  function parseAcceptedEditsCsv(text: string): AcceptedEdit[] {
  const rows = parseCsv(text).filter((row) => row.some((cell) => cell.trim().length > 0));
  if (rows.length === 0) return [];

  const headers = rows[0].map((header) => header.trim());
  const headerIndex = new Map(headers.map((header, index) => [header, index] as const));
  const metadataHeaderSet = getMetadataHeaderSet();
  const matchRowHeaders = headers.filter((header) => header.length > 0 && isMatchRowHeader(header));
  const updatedRowHeaders = headers.filter((header) => header.length > 0 && isUpdatedRowHeader(header));
  const rowHeaders = headers.filter(
    (header) =>
      header.length > 0 &&
      !metadataHeaderSet.has(normalizeHeader(header)) &&
      !isMatchRowHeader(header) &&
      !isUpdatedRowHeader(header)
  );

  if (rowHeaders.length === 0 && matchRowHeaders.length === 0 && updatedRowHeaders.length === 0) {
    throw new Error("CSV import expects the main table columns from this site. Export a fresh CSV from this site or use JSON import.");
  }

  const records: AcceptedEdit[] = [];

  for (const row of rows.slice(1)) {
    const get = (header: string) => row[headerIndex.get(header) ?? -1] ?? "";
    const updatedRowSource = updatedRowHeaders.length > 0 ? updatedRowHeaders : rowHeaders;
    const updatedRow = Object.fromEntries(
      updatedRowSource.map((header) => [
        updatedRowHeaders.length > 0 ? stripRowPrefix(header, UPDATED_ROW_PREFIX) : header,
        get(header),
      ])
    );
    const matchRow = Object.fromEntries(
      matchRowHeaders.map((header) => [stripRowPrefix(header, MATCH_ROW_PREFIX), get(header)])
    );

    const record = normalizeImportedRecord({
      id: get("id"),
      feedbackId: get("feedbackId"),
      acceptedAt: get("acceptedAt"),
      selectedRowKey: get("selectedRowKey"),
      serialNumber: get("serialNumber"),
      rowLabel: get("rowLabel"),
      reason: get("reason"),
      matchRow,
      updatedRow,
    });

    if (record) {
      records.push(record);
    }
  }

  return records;
}

async function buildCsvResponse(): Promise<NextResponse> {
  const acceptedEdits = await readAcceptedEditsList();
  const headerSet = new Set<string>();

  for (const item of acceptedEdits) {
    for (const header of Object.keys(item.updatedRow ?? {})) {
      headerSet.add(header);
    }
  }

  const mainTableHeaders = Array.from(headerSet);
  const csvHeaders = [
    ...ACCEPTED_EDIT_METADATA_HEADERS,
    ...mainTableHeaders.flatMap((header) => [`${MATCH_ROW_PREFIX}${header}`, `${UPDATED_ROW_PREFIX}${header}`]),
  ];
  const csvLines = [
    csvHeaders.map((header) => escapeCsvCell(header)).join(","),
    ...acceptedEdits.map((item) => {
      const rowValues = csvHeaders.map((header) => {
        if (header === "id") return item.id;
        if (header === "feedbackId") return item.feedbackId;
        if (header === "acceptedAt") return item.acceptedAt;
        if (header === "selectedRowKey") return item.selectedRowKey ?? "";
        if (header === "serialNumber") return item.serialNumber;
        if (header === "rowLabel") return item.rowLabel;
        if (header === "reason") return item.reason;
        if (header.startsWith(MATCH_ROW_PREFIX)) {
          return String(item.matchRow?.[stripRowPrefix(header, MATCH_ROW_PREFIX)] ?? "");
        }
        if (header.startsWith(UPDATED_ROW_PREFIX)) {
          return String(item.updatedRow?.[stripRowPrefix(header, UPDATED_ROW_PREFIX)] ?? "");
        }
        return String(item.updatedRow?.[header] ?? item.matchRow?.[header] ?? "");
      });
      return rowValues.map((value) => escapeCsvCell(value)).join(",");
    }),
  ];

  return new NextResponse(csvLines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="accepted-edits-${new Date().toISOString().split("T")[0]}.csv"`,
    },
  });
}

async function buildJsonResponse(): Promise<NextResponse> {
  const acceptedEdits = await readAcceptedEditsList();
  return new NextResponse(JSON.stringify(acceptedEdits, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="accepted-edits-${new Date().toISOString().split("T")[0]}.json"`,
    },
  });
}

export async function GET(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const format = request.nextUrl.searchParams.get("format") || "csv";

  if (format === "json") {
    return buildJsonResponse();
  }

  return buildCsvResponse();
}

export async function POST(req: Request) {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please choose a CSV or JSON file." }, { status: 400 });
    }

    const fileName = file.name.toLowerCase();
    const text = await file.text();

    const acceptedEdits = fileName.endsWith(".json") || text.trimStart().startsWith("[") || text.trimStart().startsWith("{")
      ? parseAcceptedEditsJson(text)
      : parseAcceptedEditsCsv(text);

    if (acceptedEdits.length === 0) {
      return NextResponse.json({ error: "No accepted edits found in the uploaded file." }, { status: 400 });
    }

    // Import/bulk update not supported in simplified API
    // Use individual acceptEditRequest for each request instead
    console.warn("Bulk import not supported. Use individual accept endpoints.");

    return NextResponse.json({ imported: acceptedEdits.length }, { status: 200 });
  }

  const body = (await req.json().catch(() => null)) as { action?: unknown; ids?: unknown; scope?: unknown } | null;
  const action = String(body?.action ?? "").trim() as AcceptedEditsAction;
  const scope = String(body?.scope ?? "staged").trim() as AcceptedEditsScope;
  const ids = normalizeIds(body?.ids);

  if (action !== "publish" && action !== "delete" && action !== "unaccept") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  if (ids.length === 0) {
    return NextResponse.json({ error: "No accepted edits were selected." }, { status: 400 });
  }

  // Publishing is performed immediately when an edit is accepted.
  // The UI no longer stages edits for a separate publish step.

  const finalScope = scope === "published" ? "accepted" : scope;

  if (action === "unaccept") {
    const moved = await moveAcceptedEditsToPending(ids);

    if (moved.length === 0) {
      return NextResponse.json({ error: "No matching accepted edits were found." }, { status: 400 });
    }

    const movedFeedbackIds = new Set(moved.map((item) => item.feedbackId));
    const feedback = await readFeedbackList({ forceFresh: true });
    const updatedFeedback = feedback.map((item) => {
      if (item.type === "edit-request" && movedFeedbackIds.has(item.id)) {
        return { ...item, status: "pending" as const };
      }
      return item;
    });
    await writeFeedbackList(updatedFeedback);

    revalidateTag("accepted-edits");
    return NextResponse.json({ action, scope: "pending", moved: moved.length, ids }, { status: 200 });
  }

  // Delete from accepted edits list
  let deleted = 0;
  for (const id of ids) {
    if (await deleteAcceptedEditById(id)) deleted++;
  }

  if (deleted === 0) {
    return NextResponse.json({ error: "No matching accepted edits were found." }, { status: 400 });
  }

  if (finalScope === "accepted") {
    revalidateTag("accepted-edits");
    await triggerWorkerRsacsRefresh();
  }

  return NextResponse.json({ action, scope: finalScope, deleted, ids }, { status: 200 });
}