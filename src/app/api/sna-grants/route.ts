import { NextResponse } from "next/server";
import { fetchSnaGrantData } from "@/lib/sna-grants";

export const runtime = "nodejs";

export async function GET() {
  try {
    const data = await fetchSnaGrantData();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Unable to load SNA grant data", error);
    return NextResponse.json(
      { error: "School grant data is temporarily unavailable. Please try again later." },
      { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
