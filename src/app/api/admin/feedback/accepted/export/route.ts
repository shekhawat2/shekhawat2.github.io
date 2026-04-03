import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readAcceptedEditsList } from "@/lib/accepted-edits-store";

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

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

  // CSV format (default): use the same headers as table row fields.
  const tableHeaders: string[] = [];

  for (const item of acceptedEdits) {
    for (const header of Object.keys(item.updatedRow ?? {})) {
      if (!tableHeaders.includes(header)) {
        tableHeaders.push(header);
      }
    }
    for (const header of Object.keys(item.matchRow ?? {})) {
      if (!tableHeaders.includes(header)) {
        tableHeaders.push(header);
      }
    }
  }

  const csvLines = [
    tableHeaders.map((header) => escapeCsvCell(header)).join(","),
    ...acceptedEdits.map((item) =>
      tableHeaders
        .map((header) => {
          const value = item.updatedRow?.[header] ?? item.matchRow?.[header] ?? "";
          return escapeCsvCell(String(value));
        })
        .join(",")
    ),
  ];

  const csvContent = csvLines.join("\n");

  return new NextResponse(csvContent, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="accepted-edits-${new Date().toISOString().split("T")[0]}.csv"`,
    },
  });
}
