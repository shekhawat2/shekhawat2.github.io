import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { readMergedRsacsData } from "@/lib/rsacs-data";

export const runtime = "nodejs";
// Enable ISR: revalidate every 24 hours to reduce serverless invocations
export const revalidate = 86400;

const BASE_SNAPSHOT_FILE = path.join(process.cwd(), "data", "rsacs-base-snapshot.json");

export async function GET() {
  try {
    const raw = await readFile(BASE_SNAPSHOT_FILE, "utf-8");
    const snapshot = JSON.parse(raw) as unknown;

    return NextResponse.json(snapshot, {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
        "Vercel-CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    const snapshot = await readMergedRsacsData();

    return NextResponse.json(
      {
        ...snapshot,
        version: "runtime",
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}