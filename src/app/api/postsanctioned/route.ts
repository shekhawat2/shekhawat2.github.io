import { NextRequest, NextResponse } from "next/server";
import { readPostSanctionedData } from "@/lib/postsanctioned-data";

export const dynamic = "force-dynamic";

const HEADER_DISPLAY_NAMES: Record<string, string> = {
  sno: "S.No.",
  office_id: "Office ID",
  office: "Office / Department / Place / District",
  sanctioned_aao1: "Sanctioned AAO I",
  sanctioned_aao2: "Sanctioned AAO II",
  sanctioned_jra: "Sanctioned Jr. Acct.",
  sanctioned_total: "Sanctioned Total",
  posted_aao1: "Posted AAO I",
  posted_aao2: "Posted AAO II",
  posted_jra: "Posted JRA",
  posted_total: "Posted Total",
};

export async function GET(request: NextRequest) {
  try {
    const data = await readPostSanctionedData();
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim().toLowerCase() ?? "";
    const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0", 10));
    const limit = Math.min(500, Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10)));
    const all = searchParams.get("all") === "1";

    // Get display headers
    const displayHeaders = data.headers.map((h) => HEADER_DISPLAY_NAMES[h] || h);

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
      displayHeaders,
      rows: resultRows,
      totalRows: data.totalRows,
      matchedRows: filteredRows.length,
    });
  } catch (error) {
    console.error("Error reading post sanctioned data:", error);
    return NextResponse.json(
      { error: "Failed to load post sanctioned data" },
      { status: 500 }
    );
  }
}