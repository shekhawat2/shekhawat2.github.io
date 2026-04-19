import { NextResponse } from "next/server";
import {
  appendQueryIfMissing,
  getPlayerChannelById,
  getPlayerChannels,
  parseCookiePair,
  toPublicPlayerChannel,
} from "@/lib/player-channels";

export const dynamic = "force-dynamic";
const SHOULD_PREFER_DIRECT_STREAM = Boolean(process.env.VERCEL);

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const TOKEN_EXPIRY_CLOCK_SKEW_SECONDS = 180;
const PASS_THROUGH_HEADERS = [
  "content-type",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "cache-control",
] as const;
const SOURCE_INPUT_ERROR_PATTERN =
  /invalid channels source url|unsupported channels source protocol|channels source url is required/i;

interface ChannelDetailsPayload {
  id: string;
  clearKeyId: string;
  clearKey: string;
  streamUrl: string;
  authCookie: string;
}

function isSourceInputError(message: string): boolean {
  return SOURCE_INPUT_ERROR_PATTERN.test(message);
}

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

function extractSourceFromUrl(urlValue: string): string {
  try {
    const parsed = new URL(urlValue);
    return decodePathSegment(
      parsed.searchParams.get("s") ||
      parsed.searchParams.get("source") ||
      parsed.searchParams.get("channels") ||
      "",
    );
  } catch {
    return "";
  }
}

function readSourceParam(req: Request): string {
  const requestUrl = new URL(req.url);
  const sourceFromQuery = decodePathSegment(
    requestUrl.searchParams.get("s") ||
      requestUrl.searchParams.get("source") ||
      requestUrl.searchParams.get("channels") ||
      "",
  );
  if (sourceFromQuery) {
    return sourceFromQuery;
  }

  const sourceFromHeader = decodePathSegment(req.headers.get("x-player-source") || "");
  if (sourceFromHeader) {
    return sourceFromHeader;
  }

  const refererHeader = req.headers.get("referer") || "";
  const sourceFromReferer = extractSourceFromUrl(refererHeader);
  if (sourceFromReferer) {
    return sourceFromReferer;
  }

  return "";
}

function isTruthyQueryValue(value: string | null): boolean {
  if (!value) {
    return false;
  }

  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}

function shouldForceLatestChannelsFetch(req: Request): boolean {
  const requestUrl = new URL(req.url);
  return (
    isTruthyQueryValue(requestUrl.searchParams.get("fresh")) ||
    isTruthyQueryValue(requestUrl.searchParams.get("latest"))
  );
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
  if (
    lower.endsWith(".mpd") ||
    lower.endsWith(".m3u8") ||
    lower.endsWith(".m3u") ||
    lower.endsWith(".m38u")
  ) {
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
    if (key === "source" || key === "channels") {
      continue;
    }

    target.searchParams.set(key, value);
  }

  return target;
}

function toChannelDetailsPayload(channel: {
  id: string;
  keyId?: string;
  key?: string;
  url?: string;
  cookie?: string;
}): ChannelDetailsPayload {
  return {
    id: channel.id,
    clearKeyId: channel.keyId || "",
    clearKey: channel.key || "",
    streamUrl: channel.url || "",
    authCookie: channel.cookie || "",
  };
}

function withNoStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

function buildTargetUrlWithCookie(
  channelUrl: string,
  assetPath: string,
  requestUrl: string,
  cookiePair: { name: string; value: string } | null,
): URL {
  let targetUrl = buildTargetUrl(channelUrl, assetPath, requestUrl);

  if (cookiePair) {
    targetUrl = new URL(
      appendQueryIfMissing(targetUrl.toString(), cookiePair.name, cookiePair.value),
    );
  }

  return targetUrl;
}

function pickLikelyValidChannelId(
  requestedId: string,
  channels: Array<ReturnType<typeof toPublicPlayerChannel>>,
): string {
  if (requestedId && requestedId !== "auto") {
    return requestedId;
  }

  const nowEpoch = Math.floor(Date.now() / 1000);
  const candidate = channels.find(
    (channel) => !channel.tokenExpiryEpoch || channel.tokenExpiryEpoch > nowEpoch - TOKEN_EXPIRY_CLOCK_SKEW_SECONDS,
  );

  return candidate?.id || channels[0]?.id || "";
}

async function handleChannelsRequest(req: Request) {
  try {
    const url = new URL(req.url);
    const sourceUrl = readSourceParam(req);
    const forceLatest = shouldForceLatestChannelsFetch(req);
    const channels = await getPlayerChannels(sourceUrl, {
      preferFresh: true,
      allowStaleOnError: !forceLatest,
    });
    const publicChannels = channels.map(toPublicPlayerChannel);
    const withChannelDetails = decodePathSegment(url.searchParams.get("withChannelDetails") || "");

    let channelDetails: ChannelDetailsPayload | null = null;

    if (withChannelDetails && publicChannels.length > 0) {
      const resolvedChannelId = pickLikelyValidChannelId(withChannelDetails, publicChannels);
      const detailsChannel = channels.find((channel) => channel.id === resolvedChannelId);

      if (detailsChannel) {
        channelDetails = toChannelDetailsPayload(detailsChannel);
      }
    }

    return withNoStore(NextResponse.json({
      channels: publicChannels,
      channelDetails,
      preferDirectStream: SHOULD_PREFER_DIRECT_STREAM,
    }));
  } catch (caughtError) {
    const message = caughtError instanceof Error ? caughtError.message : "Failed to load channels.";
    const status = isSourceInputError(message) ? 400 : 502;

    return NextResponse.json(
      {
        channels: [],
        channelDetails: null,
        error: message,
      },
      { status },
    );
  }
}

async function handleChannelDetailsRequest(req: Request, path: string[]) {
  const channelId = decodePathSegment(path[1]);
  if (!channelId) {
    return NextResponse.json({ error: "Missing channel id." }, { status: 400 });
  }

  try {
    const sourceUrl = readSourceParam(req);
    const forceLatest = shouldForceLatestChannelsFetch(req);
    const channel = await getPlayerChannelById(channelId, sourceUrl, {
      preferFresh: true,
      allowStaleOnError: !forceLatest,
    });
    if (!channel) {
      return NextResponse.json({ error: "Channel not found." }, { status: 404 });
    }

    return withNoStore(NextResponse.json(toChannelDetailsPayload(channel)));
  } catch (caughtError) {
    const message = caughtError instanceof Error ? caughtError.message : "Failed to load channel details.";
    const status = isSourceInputError(message) ? 400 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

async function handleStreamRequest(req: Request, path: string[]) {
  const channelId = decodePathSegment(path[1]);
  if (!channelId) {
    return new NextResponse("Missing channel id", { status: 400 });
  }

  const rawAssetPath = toAssetPath(path.slice(2));
  const assetPath = normalizeAssetPathForManifest(rawAssetPath);
  if (isUnsupportedAssetPath(assetPath)) {
    return new NextResponse("Unsupported stream path", { status: 400 });
  }

  // Manifest requests are the best point to force a latest source refresh once
  // before playback, while leaving segment fetches cache-friendly.
  const channelFetchOptions = assetPath
    ? undefined
    : {
      preferFresh: true,
      allowStaleOnError: false,
    };

  const sourceUrl = readSourceParam(req);
  let channel;
  try {
    channel = await getPlayerChannelById(channelId, sourceUrl, channelFetchOptions);
  } catch (caughtError) {
    const message = caughtError instanceof Error ? caughtError.message : "Failed to load channel.";
    const status = isSourceInputError(message) ? 400 : 502;
    return new NextResponse(message, { status });
  }

  if (!channel) {
    return new NextResponse("Channel not found", { status: 404 });
  }

  const requestCookiePair = parseCookiePair(req.headers.get("x-player-auth") || undefined);
  const cookiePair = requestCookiePair || parseCookiePair(channel.cookie);
  let targetUrl: URL;
  try {
    targetUrl = buildTargetUrlWithCookie(channel.url, assetPath, req.url, cookiePair);
  } catch {
    return new NextResponse("Failed to build stream URL", { status: 400 });
  }

  const upstreamHeaders = new Headers();
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    upstreamHeaders.set("Range", rangeHeader);
  }

  upstreamHeaders.set("User-Agent", "Mozilla/5.0");

  let upstream = await fetch(targetUrl.toString(), {
    headers: upstreamHeaders,
    redirect: "follow",
  });

  if ((upstream.status === 401 || upstream.status === 403) && sourceUrl) {
    try {
      const refreshedChannel = await getPlayerChannelById(channelId, sourceUrl, {
        preferFresh: true,
        allowStaleOnError: false,
      });

      if (refreshedChannel) {
        const refreshedCookiePair = requestCookiePair || parseCookiePair(refreshedChannel.cookie);
        const refreshedTargetUrl = buildTargetUrlWithCookie(
          refreshedChannel.url,
          assetPath,
          req.url,
          refreshedCookiePair,
        );

        upstream = await fetch(refreshedTargetUrl.toString(), {
          headers: upstreamHeaders,
          redirect: "follow",
        });
      }
    } catch {
      // Keep original upstream response when refresh/retry fails.
    }
  }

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
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const resolvedParams = await params;
  const path = resolvedParams.path || [];
  const scope = path[0] || "";

  if (scope === "channels" && path.length === 1) {
    return handleChannelsRequest(req);
  }

  if (scope === "channel" && path.length === 2) {
    return handleChannelDetailsRequest(req, path);
  }

  if (scope === "stream" && path.length >= 2) {
    return handleStreamRequest(req, path);
  }

  return NextResponse.json({ error: "Not found." }, { status: 404 });
}