import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);

  const source = (searchParams.get("source") || "").trim();

  if (!source) {
    return new NextResponse("Missing source", { status: 400 });
  }

  try {
    const upstream = await fetch(source, {
        headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "Accept": "application/json, text/plain, */*",
            "Referer": "https://noobrocks.pages.dev/",
            "Origin": "https://noobrocks.pages.dev",
        },
        cache: "no-store",
    });

    if (!upstream.ok) {
      return new NextResponse(`Upstream failed (${upstream.status})`, {
        status: upstream.status,
      });
    }

    const data = await upstream.json();

    return NextResponse.json(data);
  } catch (err) {
    return new NextResponse("Fetch error", { status: 500 });
  }
}