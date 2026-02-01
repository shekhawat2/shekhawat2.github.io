import { statSync } from "fs";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const filePath = request.nextUrl.searchParams.get("path");

  if (!filePath) {
    return NextResponse.json(
      { error: "Missing path parameter" },
      { status: 400 }
    );
  }

  try {
    const stat = statSync(filePath);
    const date = new Date(stat.mtime);
    const formatted = date.toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });

    return NextResponse.json({ lastUpdated: formatted });
  } catch (error) {
    console.error(`Error reading file stats for ${filePath}:`, error);
    return NextResponse.json(
      { lastUpdated: "Unknown" },
      { status: 200 }
    );
  }
}
