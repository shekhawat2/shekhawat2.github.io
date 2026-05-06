import { NextResponse } from "next/server";
import { readPublishedAcceptedEditsList } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
// Enable ISR: revalidate every 24 hours to reduce serverless invocations
export const revalidate = 86400;

export async function GET() {
  try {
    const edits = await readPublishedAcceptedEditsList();

    return NextResponse.json(edits, {
      headers: {
        "Cache-Control": "no-store",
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