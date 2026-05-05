import { NextResponse } from "next/server";
import { readPublishedAcceptedEditsList } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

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