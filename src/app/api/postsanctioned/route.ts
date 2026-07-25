import { NextRequest, NextResponse } from "next/server";
import { readPostSanctionedData } from "@/lib/postsanctioned-data";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const data = await readPostSanctionedData();
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim().toLowerCase() ?? "";
    const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0", 10));
    const limit = Math.min(500, Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10)));
    const all = searchParams.get("all") === "1";

    // Filter by search query
    let filteredRows = data.rows;
    if (query) {
      filteredRows = data.rows.filter((row) => {
        const searchable = Object.values(row).join(" ").toLowerCase();
        return searchable.includes(query);
      });
    }

    // Slice
    let resultRows = filteredRows;
    if (!all) {
      resultRows = filteredRows.slice(offset, offset + limit);
    }

    return NextResponse.json({
      name: data.name,
      headers: data.headers,
      displayHeaders: data.displayHeaders,
      rows: resultRows,
      totalRows: data.totalRows,
      matchedRows: filteredRows.length,
      totalCounts: data.totalCounts,
    });
  } catch (error) {
    console.error("Error reading post sanctioned data:", error);
    return NextResponse.json(
      { error: "Failed to load post sanctioned data" },
      { status: 500 }
    );
  }
}
