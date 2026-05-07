import { NextResponse } from "next/server";
import { readPublishedAcceptedEditsList } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
// Cache for 24 hours; only invalidated via revalidateTag on publish/delete
export const revalidate = 86400;

export async function GET() {
  try {
    const edits = await readPublishedAcceptedEditsList();

    return NextResponse.json(edits, {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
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