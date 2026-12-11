import { NextResponse } from "next/server";
import { fetchSnaGrantData } from "@/lib/sna-grants";

export const runtime = "nodejs";
export const revalidate = false;

export async function GET() {
  try {
    const data = await fetchSnaGrantData();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Unable to load SNA grant data", error);
    return NextResponse.json(
      { error: "School grant data is temporarily unavailable. Please try again later." },
      { status: 502 }
    );
  }
}
