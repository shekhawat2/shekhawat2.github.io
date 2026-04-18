import { NextResponse } from "next/server";
import {
  appendQueryIfMissing,
  getPlayerChannelById,
  getPlayerChannels,
  parseCookiePair,
  toPublicPlayerChannel,
} from "@/lib/player-channels";

export const dynamic = "force-dynamic";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const PASS_THROUGH_HEADERS = [
  "content-type",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "cache-control",
] as const;

function decodePathSegment(segment: string | undefined): string {
  if (!segment) {
    return "";
  }

  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return "";
  }
}

function toInlineDisposition(disposition: string | null): string {
  if (!disposition || !disposition.trim()) {
    return "inline";
  }

  return disposition.replace(/^attachment/i, "inline");
}

function toAssetPath(assetSegments: string[]): string {
  if (assetSegments.length === 0) {
    return "";
  }

  return assetSegments.filter(Boolean).join("/");
}

function normalizeAssetPathForManifest(assetPath: string): string {
  if (!assetPath) {
    return "";
  }

  const lower = assetPath.toLowerCase();
  if (lower.endsWith(".mpd") || lower.endsWith(".m3u8")) {
    return "";
  }

  return assetPath;
}

function isUnsupportedAssetPath(assetPath: string): boolean {
  if (!assetPath) {
    return false;
  }

  // Prevent open-proxy style absolute URL inputs in the catch-all segment.
  return /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(assetPath);
}

function buildTargetUrl(channelUrl: string, assetPath: string, requestUrl: string): URL {
  const upstreamManifestUrl = new URL(channelUrl);

  if (!ALLOWED_PROTOCOLS.has(upstreamManifestUrl.protocol)) {
    throw new Error("Unsupported protocol");
  }

  const basePath = upstreamManifestUrl.pathname.endsWith("/")
    ? upstreamManifestUrl.pathname
    : upstreamManifestUrl.pathname.replace(/\/[^/]*$/, "/");

  const target = assetPath
    ? new URL(assetPath.replace(/^\/+/, ""), `${upstreamManifestUrl.origin}${basePath}`)
    : new URL(upstreamManifestUrl.toString());

  const incomingUrl = new URL(requestUrl);
  for (const [key, value] of incomingUrl.searchParams.entries()) {
    target.searchParams.set(key, value);
  }

  return target;
}

async function handleChannelsRequest() {
  try {
    const channels = await getPlayerChannels();

    return NextResponse.json({
      channels: channels.map(toPublicPlayerChannel),
    });
  } catch {
    return NextResponse.json(
      {
        channels: [],
        error: "Failed to load channels.",
      },
      { status: 502 },
    );
  }
}

async function handleChannelDetailsRequest(path: string[]) {
  const channelId = decodePathSegment(path[1]);
  if (!channelId) {
    return NextResponse.json({ error: "Missing channel id." }, { status: 400 });
  }

  const channel = await getPlayerChannelById(channelId);
  if (!channel) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  return NextResponse.json({
    id: channel.id,
    clearKeyId: channel.keyId || "",
    clearKey: channel.key || "",
  });
}

async function handleStreamRequest(req: Request, path: string[]) {
  const channelId = decodePathSegment(path[1]);
  if (!channelId) {
    return new NextResponse("Missing channel id", { status: 400 });
  }

  const channel = await getPlayerChannelById(channelId);
  if (!channel) {
    return new NextResponse("Channel not found", { status: 404 });
  }

  const rawAssetPath = toAssetPath(path.slice(2));
  const assetPath = normalizeAssetPathForManifest(rawAssetPath);
  if (isUnsupportedAssetPath(assetPath)) {
    return new NextResponse("Unsupported stream path", { status: 400 });
  }

  let targetUrl: URL;
  try {
    targetUrl = buildTargetUrl(channel.url, assetPath, req.url);
  } catch {
    return new NextResponse("Failed to build stream URL", { status: 400 });
  }

  const requestCookiePair = parseCookiePair(req.headers.get("x-player-auth") || undefined);
  const cookiePair = requestCookiePair || parseCookiePair(channel.cookie);
  if (cookiePair) {
    targetUrl = new URL(
      appendQueryIfMissing(targetUrl.toString(), cookiePair.name, cookiePair.value),
    );
  }

  const upstreamHeaders = new Headers();
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    upstreamHeaders.set("Range", rangeHeader);
  }

  upstreamHeaders.set("User-Agent", "Mozilla/5.0");

  const upstream = await fetch(targetUrl.toString(), {
    headers: upstreamHeaders,
    redirect: "follow",
  });

  if (!upstream.ok && upstream.status !== 206) {
    return new NextResponse("Upstream stream request failed", {
      status: upstream.status,
    });
  }

  const responseHeaders = new Headers();

  for (const headerName of PASS_THROUGH_HEADERS) {
    const headerValue = upstream.headers.get(headerName);
    if (headerValue) {
      responseHeaders.set(headerName, headerValue);
    }
  }

  responseHeaders.set(
    "content-disposition",
    toInlineDisposition(upstream.headers.get("content-disposition")),
  );

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(
  req: Request,
  { params }: { params: { path?: string[] } },
) {
  const path = params.path || [];
  const scope = path[0] || "";

  if (scope === "channels" && path.length === 1) {
    return handleChannelsRequest();
  }

  if (scope === "channel" && path.length === 2) {
    return handleChannelDetailsRequest(path);
  }

  if (scope === "stream" && path.length >= 2) {
    return handleStreamRequest(req, path);
  }

  return NextResponse.json({ error: "Not found." }, { status: 404 });
}