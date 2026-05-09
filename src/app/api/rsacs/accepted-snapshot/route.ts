import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export const runtime = "nodejs";
export const revalidate = 86400;

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), "data", "accepted-rsacs-snapshot.json");
    const content = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(content);

    return NextResponse.json(parsed, {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch (err) {
    return NextResponse.json({ error: "Failed to load accepted snapshot." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
