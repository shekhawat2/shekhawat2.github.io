import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readAcceptedEditsList } from "@/lib/accepted-edits-store";

export async function GET(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const format = request.nextUrl.searchParams.get("format") || "csv";
  const acceptedEdits = await readAcceptedEditsList();

  if (format === "json") {
    return new NextResponse(JSON.stringify(acceptedEdits, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="accepted-edits-${new Date().toISOString().split("T")[0]}.json"`,
      },
    });
  }

  // CSV format (default)
  const headers = ["ID", "Serial Number", "Row Label", "Reason", "Accepted At"];
  const csvContent = [
    headers.join(","),
    ...acceptedEdits.map((item) =>
      [
        `"${item.id}"`,
        `"${(item.serialNumber || "").replace(/"/g, '""')}"`,
        `"${(item.rowLabel || "").replace(/"/g, '""')}"`,
        `"${(item.reason || "").replace(/"/g, '""')}"`,
        `"${item.acceptedAt ? new Date(item.acceptedAt).toISOString() : ""}"`,
      ].join(",")
    ),
  ].join("\n");

  return new NextResponse(csvContent, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="accepted-edits-${new Date().toISOString().split("T")[0]}.csv"`,
    },
  });
}
