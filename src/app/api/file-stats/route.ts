import { statSync } from "fs";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const filePath = request.nextUrl.searchParams.get("path");

  if (!filePath) {
    return NextResponse.json({ error: "Missing path" }, { status: 400 });
  }

  try {
    const stat = statSync(filePath);
    const lastUpdated = new Date(stat.mtime).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    return NextResponse.json({ lastUpdated });
  } catch {
    return NextResponse.json({ lastUpdated: "Unknown" });
  }
}
