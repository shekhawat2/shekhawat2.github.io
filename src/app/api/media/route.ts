import { NextResponse } from "next/server";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

function toInlineDisposition(disposition: string | null): string {
  if (!disposition || !disposition.trim()) {
    return "inline";
  }

  return disposition.replace(/^attachment/i, "inline");
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawTarget = (searchParams.get("url") || "").trim();

  if (!rawTarget) {
    return new NextResponse("Missing url query parameter", { status: 400 });
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(rawTarget);
  } catch {
    return new NextResponse("Invalid target URL", { status: 400 });
  }

  if (!ALLOWED_PROTOCOLS.has(targetUrl.protocol)) {
    return new NextResponse("Unsupported URL protocol", { status: 400 });
  }

  const upstreamHeaders = new Headers();
  const range = req.headers.get("range");

  if (range) {
    upstreamHeaders.set("Range", range);
  }

  upstreamHeaders.set("User-Agent", "Mozilla/5.0");

  const upstream = await fetch(targetUrl.toString(), {
    headers: upstreamHeaders,
    redirect: "follow",
  });

  if (!upstream.ok && upstream.status !== 206) {
    return new NextResponse("Upstream media request failed", { status: upstream.status });
  }

  const responseHeaders = new Headers();

  const passThroughHeaders = [
    "content-type",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
    "cache-control",
  ];

  for (const headerName of passThroughHeaders) {
    const headerValue = upstream.headers.get(headerName);
    if (headerValue) {
      responseHeaders.set(headerName, headerValue);
    }
  }

  responseHeaders.set("content-disposition", toInlineDisposition(upstream.headers.get("content-disposition")));

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
