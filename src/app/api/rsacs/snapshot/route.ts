import { NextResponse } from "next/server";
import { readPublishedRsacsSnapshot } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const snapshot = await readPublishedRsacsSnapshot();

    return NextResponse.json(snapshot, {
      headers: {
        "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to load published RSACS snapshot." },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
