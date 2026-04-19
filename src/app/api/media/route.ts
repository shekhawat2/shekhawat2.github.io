import { NextResponse } from "next/server";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const HLS_MIME_MARKERS = [
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "application/mpegurl",
  "audio/mpegurl",
];

function isLikelyHlsManifest(targetUrl: URL, contentType: string | null): boolean {
  const lowerContentType = (contentType || "").toLowerCase();
  if (HLS_MIME_MARKERS.some((marker) => lowerContentType.includes(marker))) {
    return true;
  }

  const lowerPath = targetUrl.pathname.toLowerCase();
  return (
    lowerPath.endsWith(".m3u8") ||
    lowerPath.endsWith(".m3u") ||
    lowerPath.endsWith(".m38u")
  );
}

function toMediaProxyUrl(rawUrl: string): string {
  return `/api/media?url=${encodeURIComponent(rawUrl)}`;
}

function rewriteUriValueToProxy(rawUri: string, manifestBaseUrl: URL): string {
  const trimmedUri = rawUri.trim();
  if (!trimmedUri || trimmedUri.startsWith("data:")) {
    return rawUri;
  }

  try {
    const absolute = new URL(trimmedUri, manifestBaseUrl).toString();
    return toMediaProxyUrl(absolute);
  } catch {
    return rawUri;
  }
}

function rewriteHlsPlaylist(manifestText: string, manifestBaseUrl: URL): string {
  const uriAttributeRegex = /URI=("|')([^"']+)(\1)/gi;
  const lineBreak = manifestText.includes("\r\n") ? "\r\n" : "\n";
  const rewrittenLines = manifestText.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();

    if (!trimmed) {
      return line;
    }

    if (trimmed.startsWith("#")) {
      if (!trimmed.includes("URI=")) {
        return line;
      }

      return line.replace(uriAttributeRegex, (_match, quote: string, uri: string) => {
        const rewritten = rewriteUriValueToProxy(uri, manifestBaseUrl);
        return `URI=${quote}${rewritten}${quote}`;
      });
    }

    return rewriteUriValueToProxy(trimmed, manifestBaseUrl);
  });

  return rewrittenLines.join(lineBreak);
}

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

  const isManifestRequest = !range && isLikelyHlsManifest(targetUrl, upstream.headers.get("content-type"));
  if (isManifestRequest) {
    const finalManifestUrl = new URL(upstream.url || targetUrl.toString());
    const manifestText = await upstream.text();
    const rewrittenManifest = rewriteHlsPlaylist(manifestText, finalManifestUrl);

    responseHeaders.set("content-type", "application/vnd.apple.mpegurl; charset=utf-8");

    const cacheControl = upstream.headers.get("cache-control");
    if (cacheControl) {
      responseHeaders.set("cache-control", cacheControl);
    }

    responseHeaders.set(
      "content-disposition",
      toInlineDisposition(upstream.headers.get("content-disposition")),
    );

    return new NextResponse(rewrittenManifest, {
      status: upstream.status,
      headers: responseHeaders,
    });
  }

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
