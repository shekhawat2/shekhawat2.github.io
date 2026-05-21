import { NextResponse } from "next/server";
import { readAcceptedEditsList } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const edits = await readAcceptedEditsList();

    return NextResponse.json({ version: edits.length === 0 ? "none" : edits.map((edit) => `${edit.id}:${edit.acceptedAt}`).join("|"), acceptedEdits: edits, generatedAt: new Date().toISOString() }, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to load accepted edits." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
