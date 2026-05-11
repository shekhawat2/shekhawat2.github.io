import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), "data", "accepted-rsacs-snapshot.json");
    const content = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(content);

    return NextResponse.json(parsed, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to load accepted snapshot." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
