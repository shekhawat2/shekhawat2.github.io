import { NextResponse } from "next/server";
import { readAcceptedRsacsSnapshot } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const snapshot = await readAcceptedRsacsSnapshot();

    return NextResponse.json(snapshot, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to load accepted snapshot." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
