import { NextResponse } from "next/server";
import { resolveManyUrls } from "@/lib/ozolinks-resolver";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type ResolveRequestBody = {
  urls?: string[] | string;
  showPrevious?: boolean;
  timing?: boolean;
};

function normalizeUrls(value: ResolveRequestBody["urls"]): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

export async function POST(req: Request) {
  let payload: ResolveRequestBody;

  try {
    payload = (await req.json()) as ResolveRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const urls = normalizeUrls(payload.urls);
  if (urls.length === 0) {
    return NextResponse.json({ error: "Provide at least one URL containing an id parameter." }, { status: 400 });
  }

  const result = await resolveManyUrls(urls, {
    showPrevious: Boolean(payload.showPrevious),
    timing: Boolean(payload.timing),
  });

  return NextResponse.json(result, {
    status: result.failed ? 207 : 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const url = searchParams.get("url")?.trim();
  const showPrevious = searchParams.get("showPrevious") === "1";
  const timing = searchParams.get("timing") === "1";

  if (!url) {
    return NextResponse.json({ error: "Provide a url query parameter." }, { status: 400 });
  }

  const result = await resolveManyUrls([url], {
    showPrevious,
    timing,
  });

  return NextResponse.json(result, {
    status: result.failed ? 500 : 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
