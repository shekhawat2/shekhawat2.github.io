import { NextResponse } from "next/server";
import { readPublishedAcceptedEditsList } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";

export async function GET() {
  try {
    const edits = await readPublishedAcceptedEditsList();

    return NextResponse.json(edits, {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to load published accepted edits." },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}