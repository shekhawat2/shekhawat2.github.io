"use client";

import dynamic from "next/dynamic";
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

const ShakaPlayer = dynamic(() => import("@/components/ShakaPlayer"), {
  ssr: false,
});

const VideoPlayer = dynamic(() => import("@/components/VideoPlayer"), {
  ssr: false,
});

const CHANNEL_STATUS_REFRESH_MS = 20_000;
const TOKEN_EXPIRY_CLOCK_SKEW_SECONDS = 180;
const TOKEN_EXPIRY_MIN_VALID_EPOCH_SECONDS = 1_000_000_000;
const TOKEN_EXPIRY_MAX_VALID_EPOCH_SECONDS = 9_999_999_999;
const WORKER_BASE = "https://routes.shekhawat2.workers.dev";

interface ChannelOption {
  id: string;
  name: string;
  isDash: boolean;
  tokenExpiryEpoch: number | null;
}

interface ChannelDetails {
  id: string;
  clearKeyId: string;
  clearKey: string;
  streamUrl: string;
  authCookie: string;
}

function normalizeTokenExpiryEpoch(rawTokenExpiryEpoch: unknown): number | null {
  const numericTokenExpiryEpoch =
    typeof rawTokenExpiryEpoch === "number"
      ? rawTokenExpiryEpoch
      : typeof rawTokenExpiryEpoch === "string" && rawTokenExpiryEpoch.trim()
        ? Number(rawTokenExpiryEpoch)
        : Number.NaN;

  let tokenExpiryEpoch = Number.isFinite(numericTokenExpiryEpoch)
    ? Math.floor(numericTokenExpiryEpoch)
    : null;

  if (tokenExpiryEpoch !== null && tokenExpiryEpoch >= 1_000_000_000_000) {
    tokenExpiryEpoch = Math.floor(tokenExpiryEpoch / 1000);
  }

  if (
    tokenExpiryEpoch !== null &&
    (tokenExpiryEpoch < TOKEN_EXPIRY_MIN_VALID_EPOCH_SECONDS ||
      tokenExpiryEpoch > TOKEN_EXPIRY_MAX_VALID_EPOCH_SECONDS)
  ) {
    tokenExpiryEpoch = null;
  }

  return tokenExpiryEpoch;
}

function buildChannelOptionLabel(channel: ChannelOption): string {
  const cleanedName = channel.name.replace(/\s+/g, " ").trim();

  if (!cleanedName || cleanedName.toLowerCase() === channel.id.toLowerCase()) {
    return channel.id;
  }

  return `${channel.id} - ${cleanedName}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  return value as Record<string, unknown>;
}

function normalizeChannelsResponse(payload: unknown): ChannelOption[] {
  const rootRecord = asRecord(payload);
  const rawChannels = Array.isArray(payload)
    ? payload
    : Array.isArray(rootRecord?.channels)
      ? (rootRecord.channels as unknown[])
      : [];

  const seenIds = new Set<string>();
  const normalized: ChannelOption[] = [];

  for (const item of rawChannels) {
    const record = asRecord(item);
    if (!record) continue;

    const id = String(record.id ?? record.channel_id ?? "").trim();
    if (!id || seenIds.has(id)) {
      continue;
    }

    const name = String(record.name ?? record.channel_name ?? id).trim() || id;
    const rawIsDash = record.isDash;
    const fallbackUrl = String(record.url ?? record.channel_url ?? "").trim();
    const isDash = typeof rawIsDash === "boolean" ? rawIsDash : isDashManifestUrl(fallbackUrl);
    const tokenExpiryEpoch = normalizeTokenExpiryEpoch(record.tokenExpiryEpoch);

    seenIds.add(id);
    normalized.push({ id, name, isDash, tokenExpiryEpoch });
  }

  return normalized;
}

function normalizeChannelDetails(payload: unknown): ChannelDetails | null {
  const record = asRecord(payload);
  if (!record) {
    return null;
  }

  const id = String(record.id ?? "").trim();
  if (!id) {
    return null;
  }

  return {
    id,
    clearKeyId: String(record.clearKeyId ?? "").trim(),
    clearKey: String(record.clearKey ?? "").trim(),
    streamUrl: String(record.streamUrl ?? "").trim(),
    authCookie: String(record.authCookie ?? "").trim(),
  };
}

function normalizePlayableUrl(rawUrl: string): { url: string; normalized: boolean } {
  try {
    const parsed = new URL(rawUrl);
    const normalizedPath = parsed.pathname.replace(/-\d+\.dash$/i, ".mpd");

    if (normalizedPath !== parsed.pathname) {
      parsed.pathname = normalizedPath;
      return { url: parsed.toString(), normalized: true };
    }

    return { url: rawUrl, normalized: false };
  } catch {
    return { url: rawUrl, normalized: false };
  }
}

function isDashManifestUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).pathname.toLowerCase().endsWith(".mpd");
  } catch {
    return /\.mpd(\?|$)/i.test(rawUrl);
  }
}

function isLikelyProgressiveMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, "https://player.local");
    const lowerPath = parsed.pathname.toLowerCase();
    return /\.(mp4|webm|mkv|mov|m4v|avi|flv|wmv|mpg|mpeg|m4a|mp3|aac|ogg|oga)(\?|$)/i.test(lowerPath);
  } catch {
    return /\.(mp4|webm|mkv|mov|m4v|avi|flv|wmv|mpg|mpeg|m4a|mp3|aac|ogg|oga)(\?|$)/i.test(rawUrl);
  }
}

function isHttpProtocolUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, "https://player.local");
    return parsed.protocol === "http:";
  } catch {
    return /^http:\/\//i.test(rawUrl);
  }
}

function toMediaProxyUrl(rawUrl: string): string {
  return `/api/media?url=${encodeURIComponent(rawUrl)}`;
}

function isLocalPlayerStreamUrl(rawUrl: string): boolean {
  return rawUrl.startsWith("/api/player/stream/");
}

function hasChannelsSourceQuery(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, "https://player.local");
    return parsed.searchParams.has("s") || parsed.searchParams.has("source") || parsed.searchParams.has("channels");
  } catch {
    return /(?:^|[?&])(s|source|channels)=/i.test(rawUrl);
  }
}

function detectPlayerInputUrlType(rawUrl: string): "source" | "stream" {
  const trimmedUrl = rawUrl.trim();
  if (!trimmedUrl) {
    return "source";
  }

  const streamUrlPattern =
    /\.(m3u8|m3u|m38u|mpd|dash|mp4|webm|mkv|mov|m4v|avi|flv|wmv|mpg|mpeg|m4s|ts)(\?|$)/i;

  try {
    const parsed = new URL(trimmedUrl, "https://player.local");
    const lowerPath = parsed.pathname.toLowerCase();

    if (lowerPath.startsWith("/api/player/stream/")) {
      return "stream";
    }

    const isLikelyStreamPath =
      streamUrlPattern.test(lowerPath);
    if (isLikelyStreamPath) {
      return "stream";
    }

    if (
      parsed.searchParams.has("m") ||
      parsed.searchParams.has("u") ||
      parsed.searchParams.has("url")
    ) {
      return "stream";
    }

    if (
      parsed.searchParams.has("s") ||
      parsed.searchParams.has("source") ||
      parsed.searchParams.has("channels") ||
      lowerPath.endsWith(".json")
    ) {
      return "source";
    }

    return "source";
  } catch {
    if (streamUrlPattern.test(trimmedUrl)) {
      return "stream";
    }

    return "source";
  }
}

function decodeUriComponentSafely(rawValue: string): string {
  let decoded = rawValue;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (!decoded.includes("%")) {
      break;
    }

    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) {
        break;
      }

      decoded = next;
    } catch {
      break;
    }
  }

  return decoded;
}

function unwrapNestedPlayerStreamUrl(rawUrl: string): string {
  let current = rawUrl.trim();
  if (!current) {
    return "";
  }

  const visited = new Set<string>();

  for (let depth = 0; depth < 6; depth += 1) {
    if (visited.has(current)) {
      break;
    }

    visited.add(current);

    let parsed: URL;
    try {
      parsed = new URL(current, "https://player.local");
    } catch {
      break;
    }

    const normalizedPath = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    if (!normalizedPath.endsWith("/player")) {
      break;
    }

    const nestedCandidate =
      parsed.searchParams.get("m")?.trim() ||
      parsed.searchParams.get("u")?.trim() ||
      parsed.searchParams.get("url")?.trim();

    if (!nestedCandidate) {
      break;
    }

    const decodedCandidate = decodeUriComponentSafely(nestedCandidate).trim();
    if (!decodedCandidate) {
      break;
    }

    current = decodedCandidate;
  }

  return current;
}

function appendChannelsSourceIfMissing(rawUrl: string, channelsSource: string): string {
  const trimmedUrl = rawUrl.trim();
  const trimmedSource = channelsSource.trim();

  if (
    !trimmedUrl ||
    !trimmedSource ||
    !isLocalPlayerStreamUrl(trimmedUrl) ||
    hasChannelsSourceQuery(trimmedUrl)
  ) {
    return trimmedUrl;
  }

  try {
    const parsed = new URL(trimmedUrl, "https://player.local");
    parsed.searchParams.set("source", trimmedSource);

    if (parsed.origin === "https://player.local") {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }

    return parsed.toString();
  } catch {
    const separator = trimmedUrl.includes("?") ? "&" : "?";
    return `${trimmedUrl}${separator}source=${encodeURIComponent(trimmedSource)}`;
  }
}

function sanitizePlaylistShareStreamUrl(rawUrl: string): string {
  const trimmedUrl = rawUrl.trim();
  if (!trimmedUrl) {
    return "";
  }

  const sensitiveParams = [
    "s",
    "source",
    "channels",
    "auth",
    "token",
    "cookie",
    "__hdnea__",
    "hdnea",
    "key",
    "kid",
    "clearKey",
    "clearKeyId",
    "license",
    "drmLicense",
  ];

  try {
    const parsed = new URL(trimmedUrl, "https://player.local");
    sensitiveParams.forEach((param) => parsed.searchParams.delete(param));

    if (parsed.origin === "https://player.local") {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }

    return parsed.toString();
  } catch {
    let sanitized = trimmedUrl;
    sensitiveParams.forEach((param) => {
      sanitized = sanitized.replace(new RegExp(`([?&])${param}=[^&#]*`, "gi"), "$1");
    });

    return sanitized.replace(/[?&]+/g, (match) => (match.includes("?") ? "?" : "&")).replace(/\?&/, "?").replace(/[?&]$/, "");
  }
}

function parseCookiePair(rawCookie?: string): { name: string; value: string } | null {
  if (!rawCookie) return null;

  const normalized = rawCookie.replace(/^cookie\s*:\s*/i, "").trim();
  if (!normalized) return null;

  const firstPair = normalized
    .split(";")
    .map((part) => part.trim())
    .find(Boolean);

  if (!firstPair) return null;

  const eqIndex = firstPair.indexOf("=");
  if (eqIndex <= 0 || eqIndex === firstPair.length - 1) return null;

  return {
    name: firstPair.slice(0, eqIndex).trim(),
    value: firstPair.slice(eqIndex + 1).trim(),
  };
}

function appendQueryIfMissing(urlString: string, name: string, value: string): string {
  if (urlString.includes(`${name}=`)) {
    return urlString;
  }

  const hashIndex = urlString.indexOf("#");
  const beforeHash = hashIndex >= 0 ? urlString.slice(0, hashIndex) : urlString;
  const hashPart = hashIndex >= 0 ? urlString.slice(hashIndex) : "";
  const separator = beforeHash.includes("?") ? "&" : "?";

  return `${beforeHash}${separator}${name}=${value}${hashPart}`;
}

function hasLikelyValidToken(channel: ChannelOption): boolean {
  if (!channel.tokenExpiryEpoch) {
    return true;
  }

  const nowEpoch = Math.floor(Date.now() / 1000);
  return channel.tokenExpiryEpoch > nowEpoch - TOKEN_EXPIRY_CLOCK_SKEW_SECONDS;
}

function extractVideoCodecsFromMpd(mpdText: string): string[] {
  const codecs = new Set<string>();
  const adaptationSetRegex =
    /<AdaptationSet\b[^>]*contentType\s*=\s*"video"[^>]*>([\s\S]*?)<\/AdaptationSet>/gi;
  const codecRegex = /codecs\s*=\s*"([^"]+)"/gi;

  let adaptationMatch: RegExpExecArray | null;
  while ((adaptationMatch = adaptationSetRegex.exec(mpdText)) !== null) {
    const block = adaptationMatch[1] || "";
    let codecMatch: RegExpExecArray | null;
    while ((codecMatch = codecRegex.exec(block)) !== null) {
      const value = String(codecMatch[1] || "").trim();
      if (value) {
        codecs.add(value);
      }
    }
  }

  return Array.from(codecs);
}

function isSupportedVideoCodec(codec: string): boolean {
  if (typeof window === "undefined") {
    return true;
  }

  const mediaSourceLike = (window as typeof window & {
    MediaSource?: { isTypeSupported?: (type: string) => boolean };
  }).MediaSource;

  if (!mediaSourceLike?.isTypeSupported) {
    return true;
  }

  return mediaSourceLike.isTypeSupported(`video/mp4; codecs="${codec}"`);
}

function formatCodecLabel(codec: string): string {
  if (/^(hvc1|hev1)/i.test(codec)) {
    return `HEVC (${codec})`;
  }

  if (/^(avc1|avc3)/i.test(codec)) {
    return `AVC (${codec})`;
  }

  return codec;
}

async function detectUnsupportedDashCodec(streamUrl: string): Promise<string | null> {
  try {
    const response = await fetch(streamUrl, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }

    const mpdText = await response.text();
    const codecs = extractVideoCodecsFromMpd(mpdText);
    if (codecs.length === 0) {
      return null;
    }

    const unsupportedCodec = codecs.find((codec) => !isSupportedVideoCodec(codec));
    return unsupportedCodec || null;
  } catch {
    return null;
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to legacy copy path.
    }
  }

  if (typeof document === "undefined") {
    return false;
  }

  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.setAttribute("readonly", "true");
  textArea.style.position = "fixed";
  textArea.style.opacity = "0";
  textArea.style.pointerEvents = "none";

  document.body.appendChild(textArea);
  textArea.select();
  textArea.setSelectionRange(0, text.length);

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }

  document.body.removeChild(textArea);
  return copied;
}

function buildPlayerShareUrl(params: {
  channelId: string;
  streamUrl: string;
  licenseUrl: string;
  authCookie: string;
  clearKeyId: string;
  clearKey: string;
  channelsSourceUrl: string;
  playlistIndex: number | null;
}): string {
  if (typeof window === "undefined") {
    return "";
  }

  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";

  if (typeof params.playlistIndex === "number" && Number.isInteger(params.playlistIndex) && params.playlistIndex >= 0) {
    url.searchParams.set("p", String(params.playlistIndex));
  }

  if (params.channelId) {
    url.searchParams.set("c", params.channelId);
  }

  if (params.streamUrl) {
    url.searchParams.set("m", params.streamUrl);
  }

  if (params.licenseUrl) {
    url.searchParams.set("l", params.licenseUrl);
  }

  if (params.authCookie) {
    url.searchParams.set("a", params.authCookie);
  }

  if (params.clearKeyId) {
    url.searchParams.set("kid", params.clearKeyId);
  }

  if (params.clearKey) {
    url.searchParams.set("k", params.clearKey);
  }

  if (params.channelsSourceUrl) {
    url.searchParams.set("s", params.channelsSourceUrl);
  }

  return url.toString();
}

function buildChannelsRequestUrl(
  channelsApiUrl: string,
  sourceUrl: string,
  withChannelDetails?: string,
  forceLatest = false,
): string {
  const queryParams = new URLSearchParams();
  queryParams.set("source", sourceUrl.trim());

  if (withChannelDetails) {
    queryParams.set("withChannelDetails", withChannelDetails);
  }

  if (forceLatest) {
    queryParams.set("fresh", "1");
  }

  return `${channelsApiUrl}?${queryParams.toString()}`;
}

function buildChannelDetailsUrl(channelId: string, sourceUrl: string, forceLatest = false): string {
  const encodedChannelId = encodeURIComponent(channelId);
  const trimmedSource = sourceUrl.trim();
  const queryParams = new URLSearchParams();

  if (trimmedSource) {
    queryParams.set("source", trimmedSource);
  }

  if (forceLatest) {
    queryParams.set("fresh", "1");
  }

  const query = queryParams.toString();

  if (!query) {
    return `/api/player/channel/${encodedChannelId}`;
  }

  return `/api/player/channel/${encodedChannelId}?${query}`;
}

function extractApiErrorMessage(errorPayload: unknown): string {
  const payloadRecord = asRecord(errorPayload);
  return typeof payloadRecord?.error === "string" ? payloadRecord.error.trim() : "";
}

function PlayerPageContent() {
  const searchParams = useSearchParams();

  const channelsApiUrl = "/api/player/channels";

  const {
    initialStreamUrl,
    initialLicenseUrl,
    initialAuthCookie,
    initialClearKeyId,
    initialClearKey,
    initialChannelsSourceUrl,
    requestedChannelId,
    requestedPlaylistIndex,
    hasExplicitUrl,
    normalized: normalizedOnLoad,
  } = useMemo(() => {
    const rawFromQuery =
      searchParams.get("m")?.trim() ||
      searchParams.get("u")?.trim() ||
      searchParams.get("url")?.trim();
    const resolved = unwrapNestedPlayerStreamUrl(rawFromQuery || "");
    const normalizedResult = normalizePlayableUrl(resolved);
    const fromLicenseQuery = searchParams.get("l")?.trim() || searchParams.get("license")?.trim();
    const fromAuthCookieQuery =
      searchParams.get("a")?.trim() ||
      searchParams.get("authCookie")?.trim() ||
      searchParams.get("auth")?.trim();
    const fromClearKeyIdQuery =
      searchParams.get("kid")?.trim() || searchParams.get("clearKeyId")?.trim() || searchParams.get("i")?.trim();
    const fromClearKeyQuery =
      searchParams.get("k")?.trim() || searchParams.get("clearKey")?.trim() || searchParams.get("key")?.trim();
    const fromSourceQuery =
      searchParams.get("s")?.trim() ||
      searchParams.get("source")?.trim() ||
      searchParams.get("channels")?.trim();
    const fromIdQuery = searchParams.get("c")?.trim() || searchParams.get("id")?.trim();
    const fromPlaylistIndexQuery = searchParams.get("p")?.trim();
    const parsedPlaylistIndex =
      fromPlaylistIndexQuery && /^\d+$/.test(fromPlaylistIndexQuery)
        ? Number.parseInt(fromPlaylistIndexQuery, 10)
        : Number.NaN;

    return {
      initialStreamUrl: normalizedResult.url,
      initialLicenseUrl: fromLicenseQuery || "",
      initialAuthCookie: fromAuthCookieQuery || "",
      initialClearKeyId: fromClearKeyIdQuery || "",
      initialClearKey: fromClearKeyQuery || "",
      initialChannelsSourceUrl: fromSourceQuery || "",
      requestedChannelId: fromIdQuery || "",
      requestedPlaylistIndex: Number.isInteger(parsedPlaylistIndex) && parsedPlaylistIndex >= 0
        ? parsedPlaylistIndex
        : null,
      hasExplicitUrl: Boolean(rawFromQuery),
      normalized: normalizedResult.normalized,
    };
  }, [searchParams]);

  const [channels, setChannels] = useState<ChannelOption[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [channelsSourceUrl, setChannelsSourceUrl] = useState(initialChannelsSourceUrl);
  const channelsSourceUrlRef = useRef(initialChannelsSourceUrl);
  const [selectedChannelId, setSelectedChannelId] = useState(requestedChannelId);

  const [urlInput, setUrlInput] = useState(initialStreamUrl);
  const [primaryUrlInput, setPrimaryUrlInput] = useState(initialStreamUrl || initialChannelsSourceUrl);
  const [licenseInput, setLicenseInput] = useState(initialLicenseUrl);
  const [authCookieInput, setAuthCookieInput] = useState(initialAuthCookie);
  const [clearKeyIdInput, setClearKeyIdInput] = useState(initialClearKeyId);
  const [clearKeyInput, setClearKeyInput] = useState(initialClearKey);

  const manualChannelInputsRef = useRef({
    authCookieInput: initialAuthCookie,
    clearKeyIdInput: initialClearKeyId,
    clearKeyInput: initialClearKey,
    licenseInput: initialLicenseUrl,
  });

  useEffect(() => {
    manualChannelInputsRef.current = {
      authCookieInput,
      clearKeyIdInput,
      clearKeyInput,
      licenseInput,
    };
  }, [authCookieInput, clearKeyIdInput, clearKeyInput, licenseInput]);

  useEffect(() => {
    channelsSourceUrlRef.current = channelsSourceUrl;
  }, [channelsSourceUrl]);

  const [playableUrl, setPlayableUrl] = useState(initialStreamUrl);
  const [licenseUrl, setLicenseUrl] = useState(initialLicenseUrl);
  const [authCookie, setAuthCookie] = useState(initialAuthCookie);
  const [clearKeyId, setClearKeyId] = useState(initialClearKeyId);
  const [clearKey, setClearKey] = useState(initialClearKey);
  const [normalized, setNormalized] = useState(normalizedOnLoad);
  const [isDashMode, setIsDashMode] = useState(isDashManifestUrl(initialStreamUrl));
  const [hidePresetValues, setHidePresetValues] = useState(false);
  const [playerReloadNonce, setPlayerReloadNonce] = useState(0);
  const [manualAuthOverrideEnabled, setManualAuthOverrideEnabled] = useState(Boolean(initialAuthCookie));
  const [preferDirectChannelStream, setPreferDirectChannelStream] = useState(false);
  const [copyChannelLinkStatus, setCopyChannelLinkStatus] = useState<
    { type: "success" | "error"; message: string } | null
  >(null);
  const initialChannelSelectionDoneRef = useRef(false);
  const preferDirectChannelStreamRef = useRef(false);

  const fetchLatestChannelsSnapshot = useCallback(
    async (sourceValue: string, withChannelDetails?: string) => {
      const requestUrl = buildChannelsRequestUrl(
        channelsApiUrl,
        sourceValue,
        withChannelDetails,
        true,
      );

      const response = await fetch(requestUrl, { cache: "no-store" });
      if (!response.ok) {
        const errorPayload = (await response.json().catch(() => null)) as unknown;
        const apiErrorMessage = extractApiErrorMessage(errorPayload);
        throw new Error(apiErrorMessage || `Failed to load channels (${response.status})`);
      }

      const payload = (await response.json()) as unknown;
      const payloadRecord = asRecord(payload);

      return {
        normalizedChannels: normalizeChannelsResponse(payload),
        prefetchedDetails: normalizeChannelDetails(payloadRecord?.channelDetails),
        nextPreferDirect: payloadRecord?.preferDirectStream === true,
      };
    },
    [channelsApiUrl],
  );

  const applySelectedChannel = useCallback(
    async (channel: ChannelOption, prefetchedDetails: ChannelDetails | null = null) => {
      const shouldPreferDirect = preferDirectChannelStreamRef.current;
      const activeChannelsSourceUrl = channelsSourceUrlRef.current.trim();
      const sourceParam = activeChannelsSourceUrl
        ? `?source=${encodeURIComponent(activeChannelsSourceUrl)}`
        : "";
      const proxyStreamUrl = channel.isDash
        ? `${WORKER_BASE}/api/player/stream/${encodeURIComponent(channel.id)}/manifest.mpd${sourceParam}`
        : `${WORKER_BASE}/api/player/stream/${encodeURIComponent(channel.id)}/playlist.m3u8${sourceParam}`;
      const {
        authCookieInput: currentAuthCookieInput,
        clearKeyIdInput: currentClearKeyIdInput,
        clearKeyInput: currentClearKeyInput,
        licenseInput: currentLicenseInput,
      } = manualChannelInputsRef.current;
      const manualAuthCookie = manualAuthOverrideEnabled ? currentAuthCookieInput.trim() : "";
      const manualClearKeyId = currentClearKeyIdInput.trim();
      const manualClearKey = currentClearKeyInput.trim();
      let channelStreamUrl =
        prefetchedDetails?.id === channel.id ? prefetchedDetails.streamUrl.trim() : "";
      let channelAuthCookie =
        prefetchedDetails?.id === channel.id ? prefetchedDetails.authCookie.trim() : "";

      setSelectedChannelId(channel.id);

      // Keep channel values active, but hide them from editable fields by default.
      setUrlInput("");
      setHidePresetValues(true);

      let effectiveClearKeyId = manualClearKeyId;
      let effectiveClearKey = manualClearKey;
      const needsDashKeys = channel.isDash && !(manualClearKeyId && manualClearKey);
      const needsDirectStreamDetails = shouldPreferDirect && !channelStreamUrl;

      if (needsDashKeys || needsDirectStreamDetails) {
        if (prefetchedDetails?.id === channel.id) {
          effectiveClearKeyId = prefetchedDetails.clearKeyId;
          effectiveClearKey = prefetchedDetails.clearKey;
          channelStreamUrl = prefetchedDetails.streamUrl.trim();
          channelAuthCookie = prefetchedDetails.authCookie.trim();
        } else {
          try {
            const detailsUrl = buildChannelDetailsUrl(channel.id, activeChannelsSourceUrl, true);
            const response = await fetch(detailsUrl, { cache: "no-store" });

            if (response.ok) {
              const payload = (await response.json()) as unknown;
              const details = normalizeChannelDetails(payload);
              if (details) {
                effectiveClearKeyId = details.clearKeyId;
                effectiveClearKey = details.clearKey;
                channelStreamUrl = details.streamUrl;
                channelAuthCookie = details.authCookie;
              }
            }
          } catch {
            // Keep existing playback state; manual key entry still works.
          }
        }
      }

      const effectiveAuthCookie = shouldPreferDirect
        ? channelAuthCookie || manualAuthCookie
        : manualAuthCookie || channelAuthCookie;
      let streamUrl = proxyStreamUrl;

      if (shouldPreferDirect && channelStreamUrl) {
        const cookiePair = parseCookiePair(effectiveAuthCookie);
        streamUrl = cookiePair
          ? appendQueryIfMissing(channelStreamUrl, cookiePair.name, cookiePair.value)
          : channelStreamUrl;
      }

      if (shouldPreferDirect && channel.isDash) {
        const unsupportedCodec = await detectUnsupportedDashCodec(streamUrl);
        if (unsupportedCodec) {
          setChannelsError(
            `This channel uses ${formatCodecLabel(unsupportedCodec)}, which is not supported on this device/browser.`,
          );
          return;
        }
      }

      // Apply once so playback starts immediately without an extra player restart.
      setPlayableUrl(streamUrl);
      setNormalized(false);
      setIsDashMode(channel.isDash);
      setLicenseUrl(currentLicenseInput.trim());
      setAuthCookie(effectiveAuthCookie);
      setClearKeyId(effectiveClearKeyId);
      setClearKey(effectiveClearKey);
      setPlayerReloadNonce((current) => current + 1);
      setChannelsError(null);
    },
    [manualAuthOverrideEnabled],
  );

  useEffect(() => {
    let cancelled = false;

    const loadChannels = async (showLoading: boolean) => {
      if (showLoading) {
        setChannelsLoading(true);
        setChannelsError(null);
      }

      try {
        const sourceValue = channelsSourceUrl.trim();
        const localUrlMissingSource =
          hasExplicitUrl &&
          isLocalPlayerStreamUrl(initialStreamUrl) &&
          !hasChannelsSourceQuery(initialStreamUrl);
        if (!sourceValue) {
          setChannels([]);
          setChannelsLoading(false);
          const needsSourceForInitialSelection =
            localUrlMissingSource || Boolean(requestedChannelId) || requestedPlaylistIndex !== null;
          if (needsSourceForInitialSelection) {
            setChannelsError("Channels source URL is required. Enter URL and click Apply.");
          } else {
            setChannelsError(null);
          }
          return;
        }

        const shouldApplyInitialSelection = !initialChannelSelectionDoneRef.current;
        const detailsHint = requestedChannelId || "auto";
        const { normalizedChannels, prefetchedDetails, nextPreferDirect } = await fetchLatestChannelsSnapshot(
          sourceValue,
          shouldApplyInitialSelection ? detailsHint : undefined,
        );
        preferDirectChannelStreamRef.current = nextPreferDirect;
        setPreferDirectChannelStream(nextPreferDirect);

        if (cancelled) return;

        setChannels(normalizedChannels);
        setChannelsLoading(false);

        if (normalizedChannels.length === 0) {
          setChannelsError("No channels found in channels source.");
          return;
        }

        if (shouldApplyInitialSelection) {
          if (requestedPlaylistIndex !== null) {
            const channelByIndex = normalizedChannels[requestedPlaylistIndex] || null;
            if (channelByIndex) {
              const detailsByIndex =
                prefetchedDetails?.id === channelByIndex.id ? prefetchedDetails : null;
              initialChannelSelectionDoneRef.current = true;
              void applySelectedChannel(channelByIndex, detailsByIndex);
              return;
            }

            setChannelsError(`Playlist index ${requestedPlaylistIndex} not found in source.`);
          }

          if (requestedChannelId) {
            const requested = normalizedChannels.find((channel) => channel.id === requestedChannelId);

            if (requested && hasLikelyValidToken(requested)) {
              initialChannelSelectionDoneRef.current = true;
              void applySelectedChannel(requested, prefetchedDetails);
              return;
            }

            if (requested && !hasLikelyValidToken(requested)) {
              setChannelsError(
                `Channel id ${requestedChannelId} is currently expired. It will re-enable automatically when tokens refresh.`,
              );
            } else {
              setChannelsError(`Channel id ${requestedChannelId} not found in source.`);
            }
          }

          if (!hasExplicitUrl) {
            const fallbackChannel = normalizedChannels.find(hasLikelyValidToken) || normalizedChannels[0];
            if (fallbackChannel) {
              const fallbackDetails =
                prefetchedDetails?.id === fallbackChannel.id ? prefetchedDetails : null;
              initialChannelSelectionDoneRef.current = true;
              void applySelectedChannel(fallbackChannel, fallbackDetails);
            } else {
              setChannelsError("No channels found in channels source.");
            }
          }

          initialChannelSelectionDoneRef.current = true;
        }
      } catch (caughtError) {
        if (cancelled) return;

        const message =
          caughtError instanceof Error ? caughtError.message : "Failed to load channels source.";
        setChannelsLoading(false);

        if (showLoading) {
          setChannels([]);
          setChannelsError(message);
        }
      }
    };

    void loadChannels(true);

    const refreshTimer = window.setInterval(() => {
      void loadChannels(false);
    }, CHANNEL_STATUS_REFRESH_MS);

    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, [
    requestedChannelId,
    requestedPlaylistIndex,
    hasExplicitUrl,
    initialStreamUrl,
    applySelectedChannel,
    fetchLatestChannelsSnapshot,
    channelsSourceUrl,
  ]);

  useEffect(() => {
    if (!copyChannelLinkStatus) {
      return;
    }

    const timer = window.setTimeout(() => {
      setCopyChannelLinkStatus(null);
    }, 2500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [copyChannelLinkStatus]);

  const handleChannelChange = (channelId: string) => {
    const selected = channels.find((channel) => channel.id === channelId);
    if (!selected) return;

    const applySelection = async () => {
      if (hasLikelyValidToken(selected)) {
        setChannelsError(null);
        await applySelectedChannel(selected, null);
        return;
      }

      const sourceValue = channelsSourceUrlRef.current.trim();
      if (sourceValue) {
        try {
          const { normalizedChannels, prefetchedDetails, nextPreferDirect } = await fetchLatestChannelsSnapshot(
            sourceValue,
            channelId,
          );

          setChannels(normalizedChannels);
          preferDirectChannelStreamRef.current = nextPreferDirect;
          setPreferDirectChannelStream(nextPreferDirect);

          const refreshedChannel = normalizedChannels.find((channel) => channel.id === channelId);
          if (refreshedChannel && hasLikelyValidToken(refreshedChannel)) {
            setChannelsError(null);
            const refreshedDetails =
              prefetchedDetails?.id === refreshedChannel.id ? prefetchedDetails : null;
            await applySelectedChannel(refreshedChannel, refreshedDetails);
            return;
          }
        } catch {
          // Fall through and keep the user-facing expiry message below.
        }
      }

      setChannelsError(
        `Channel id ${selected.id} is currently expired. It will re-enable automatically when tokens refresh.`,
      );
    };

    void applySelection();
  };

  const handleCopyPlaylistPageLink = useCallback(async () => {
    const rawStreamUrlForShare = playableUrl.trim() || urlInput.trim();
    const channelsSourceForShare = channelsSourceUrl.trim();
    const selectedChannelIdForShare = selectedChannelId.trim();
    const localProxyStream = isLocalPlayerStreamUrl(rawStreamUrlForShare);
    const useSourceOnlyPlaylist = Boolean(channelsSourceForShare && selectedChannelIdForShare);

    const streamUrlForShare = useSourceOnlyPlaylist || localProxyStream
      ? ""
      : sanitizePlaylistShareStreamUrl(rawStreamUrlForShare);

    if (!useSourceOnlyPlaylist && localProxyStream && !channelsSourceForShare) {
      setCopyChannelLinkStatus({
        type: "error",
        message: "Playlist URL needs Source. Enter Source URL and click Use.",
      });
      return;
    }

    if (!useSourceOnlyPlaylist && (!rawStreamUrlForShare || (!localProxyStream && !streamUrlForShare))) {
      setCopyChannelLinkStatus({
        type: "error",
        message: "Load a stream before copying the playlist URL.",
      });
      return;
    }

    const shareUrl = buildPlayerShareUrl({
      channelId: "",
      streamUrl: streamUrlForShare,
      licenseUrl: "",
      authCookie: "",
      clearKeyId: "",
      clearKey: "",
      channelsSourceUrl: channelsSourceForShare,
      playlistIndex: null,
    });
    if (!shareUrl) {
      setCopyChannelLinkStatus({ type: "error", message: "Unable to build playlist URL in this environment." });
      return;
    }

    const copied = await copyTextToClipboard(shareUrl);
    setCopyChannelLinkStatus(
      copied
        ? { type: "success", message: "Playlist page URL copied (compact, no keys/tokens)." }
        : { type: "error", message: "Copy failed. Please copy from the address bar." },
    );
  }, [
    playableUrl,
    urlInput,
    channelsSourceUrl,
    selectedChannelId,
  ]);

  const handleCopyChannelPageLink = useCallback(async () => {
    const channelId = selectedChannelId.trim();
    const channelsSourceForShare = channelsSourceUrl.trim();

    if (!channelId) {
      setCopyChannelLinkStatus({ type: "error", message: "Select a channel before copying channel URL." });
      return;
    }

    const shareUrl = buildPlayerShareUrl({
      channelId,
      streamUrl: "",
      licenseUrl: "",
      authCookie: "",
      clearKeyId: "",
      clearKey: "",
      channelsSourceUrl: channelsSourceForShare,
      playlistIndex: null,
    });
    if (!shareUrl) {
      setCopyChannelLinkStatus({ type: "error", message: "Unable to build channel URL in this environment." });
      return;
    }

    const copied = await copyTextToClipboard(shareUrl);
    setCopyChannelLinkStatus(
      copied
        ? { type: "success", message: "Channel page URL copied." }
        : { type: "error", message: "Copy failed. Please copy from the address bar." },
    );
  }, [selectedChannelId, channelsSourceUrl]);

  const loadStream = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const applySourceUrl = async (rawSourceUrl: string) => {
      const nextSourceUrl = rawSourceUrl.trim();
      if (!nextSourceUrl) {
        return;
      }

      setPrimaryUrlInput(nextSourceUrl);
      setUrlInput("");
      setHidePresetValues(false);
      setChannels([]);
      setChannelsLoading(true);
      setSelectedChannelId("");
      setChannelsError(null);

      initialChannelSelectionDoneRef.current = false;
      channelsSourceUrlRef.current = nextSourceUrl;
      setChannelsSourceUrl(nextSourceUrl);

      try {
        const { normalizedChannels, prefetchedDetails, nextPreferDirect } = await fetchLatestChannelsSnapshot(
          nextSourceUrl,
          "auto",
        );
        preferDirectChannelStreamRef.current = nextPreferDirect;
        setPreferDirectChannelStream(nextPreferDirect);

        setChannels(normalizedChannels);
        setChannelsLoading(false);

        if (normalizedChannels.length === 0) {
          channelsSourceUrlRef.current = "";
          setChannelsSourceUrl("");
          setChannels([]);
          setSelectedChannelId("");
          applyManualStreamUrl(nextSourceUrl);
          return;
        }

        const fallbackChannel = normalizedChannels.find(hasLikelyValidToken) || normalizedChannels[0];
        if (!fallbackChannel) {
          channelsSourceUrlRef.current = "";
          setChannelsSourceUrl("");
          setChannels([]);
          setSelectedChannelId("");
          applyManualStreamUrl(nextSourceUrl);
          return;
        }

        const fallbackDetails =
          prefetchedDetails?.id === fallbackChannel.id ? prefetchedDetails : null;
        initialChannelSelectionDoneRef.current = true;
        await applySelectedChannel(fallbackChannel, fallbackDetails);
      } catch {
        setChannelsLoading(false);
        setChannels([]);
        channelsSourceUrlRef.current = "";
        setChannelsSourceUrl("");
        setSelectedChannelId("");
        setChannelsError(null);

        // If URL is not valid channels JSON, treat it as direct stream/video URL.
        applyManualStreamUrl(nextSourceUrl);
      }
    };

    const applyManualStreamUrl = (rawStreamUrlInput: string) => {
      const rawStreamUrl = unwrapNestedPlayerStreamUrl(rawStreamUrlInput);
      if (!rawStreamUrl) {
        return;
      }

      setPrimaryUrlInput(rawStreamUrl);
      setUrlInput(rawStreamUrl);

      const submittedAuthCookie = authCookieInput.trim();
      const nextAuthCookie = submittedAuthCookie || authCookie;
      const nextClearKeyId = clearKeyIdInput.trim() || clearKeyId;
      const nextClearKey = clearKeyInput.trim() || clearKey;

      const normalizedResult = normalizePlayableUrl(rawStreamUrl);
      const playableWithSource = appendChannelsSourceIfMissing(normalizedResult.url, channelsSourceUrl);
      let nextIsDash = isDashManifestUrl(playableWithSource);

      if (isLocalPlayerStreamUrl(playableWithSource) && selectedChannelId) {
        const selected = channels.find((channel) => channel.id === selectedChannelId);
        if (selected) {
          nextIsDash = selected.isDash;
        }
      }

      setPlayableUrl(playableWithSource);
      setNormalized(normalizedResult.normalized);
      setIsDashMode(nextIsDash);
      setLicenseUrl(licenseInput.trim());
      setManualAuthOverrideEnabled(Boolean(submittedAuthCookie));
      setAuthCookie(nextAuthCookie);
      setClearKeyId(nextClearKeyId);
      setClearKey(nextClearKey);
      setHidePresetValues(false);
      setChannelsError(null);
      setPlayerReloadNonce((current) => current + 1);
    };

    const enteredUrl = unwrapNestedPlayerStreamUrl(primaryUrlInput);
    if (enteredUrl && enteredUrl !== primaryUrlInput.trim()) {
      setPrimaryUrlInput(enteredUrl);
    }

    if (!enteredUrl) {
      const fallbackStreamUrl = urlInput.trim() || playableUrl.trim();
      const fallbackSourceUrl = channelsSourceUrl.trim();

      if (fallbackStreamUrl) {
        applyManualStreamUrl(fallbackStreamUrl);
        return;
      }

      if (fallbackSourceUrl) {
        setChannelsError(null);
        return;
      }

      setChannelsError("Enter either Source URL or Stream URL.");
      return;
    }

    const detectedInputType = detectPlayerInputUrlType(enteredUrl);
    if (detectedInputType === "source") {
      await applySourceUrl(enteredUrl);
      return;
    }

    applyManualStreamUrl(enteredUrl);
  };

  const isDash = isDashMode;
  const playableUrlTrimmed = playableUrl.trim();
  const playableUrlWithSource = appendChannelsSourceIfMissing(playableUrlTrimmed, channelsSourceUrl);
  const localPlayableMissingSource =
    isLocalPlayerStreamUrl(playableUrlWithSource) && !hasChannelsSourceQuery(playableUrlWithSource);
  const hasPlayableUrl = Boolean(playableUrlWithSource);
  const hasSourceOrStreamInput = Boolean(
    primaryUrlInput.trim() || channelsSourceUrl.trim() || urlInput.trim() || playableUrlWithSource,
  );
  const shouldBypassMediaProxy =
    !isDash &&
    !isLocalPlayerStreamUrl(playableUrlWithSource) &&
    isLikelyProgressiveMediaUrl(playableUrlWithSource) &&
    !isHttpProtocolUrl(playableUrlWithSource);
  const baseSourceUrl = !hasPlayableUrl
    ? ""
    : isDash
      ? playableUrlWithSource
      : isLocalPlayerStreamUrl(playableUrlWithSource)
        ? playableUrlWithSource
          : shouldBypassMediaProxy
            ? playableUrlWithSource
            : toMediaProxyUrl(playableUrlWithSource);
  const localAuthPair = parseCookiePair(authCookie);
  const sourceUrl =
    !isDash && isLocalPlayerStreamUrl(baseSourceUrl) && localAuthPair
      ? appendQueryIfMissing(baseSourceUrl, localAuthPair.name, localAuthPair.value)
      : baseSourceUrl;
  const playerKey = `player-${playerReloadNonce}`;
  const selectOptionStyle = { backgroundColor: "#0f172a", color: "#e2e8f0" };

  return (
    <div className="flex flex-col items-center justify-center p-4 md:p-6">
      <h1 className="text-2xl font-bold mb-2">Video Player</h1>

      <div className="w-full max-w-3xl mb-3">
        {hasPlayableUrl &&
          (isDash ? (
            <ShakaPlayer
              key={playerKey}
              src={sourceUrl}
              licenseServerUrl={licenseUrl || undefined}
              authCookie={authCookie || undefined}
              clearKeyId={clearKeyId || undefined}
              clearKey={clearKey || undefined}
              autoPlay
            />
          ) : (
            <VideoPlayer key={playerKey} src={sourceUrl} autoPlay />
          ))}
      </div>

      <form onSubmit={loadStream} className="w-full max-w-3xl mb-3 space-y-2">
        <div className="rounded-lg border border-slate-700/70 bg-slate-900/40 px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[11px] font-semibold tracking-wide text-slate-300 uppercase">
              URL
            </span>
            <input
              type="url"
              value={primaryUrlInput}
              onChange={(event) => {
                setPrimaryUrlInput(event.target.value);
                setHidePresetValues(false);
              }}
              className="min-w-0 flex-1 rounded-md border border-white/20 bg-black/30 px-2.5 py-1.5 text-xs"
              placeholder="Paste source URL or stream URL"
            />
            <button
              type="submit"
              className="shrink-0 rounded-md border border-slate-500/80 bg-slate-900/70 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-sky-400 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={!primaryUrlInput.trim()}
            >
              Apply
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-tight text-slate-400">
            Auto-detects URL type. Manifest/video links (m3u8/mpd/mp4/webm/mov/etc) play directly, others are treated as Source.
          </p>
        </div>

        {!hasSourceOrStreamInput && (
          <p className="text-xs leading-tight text-amber-300">
            Enter either Source URL or Stream URL to start playback.
          </p>
        )}

        <label className="block">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="block text-xs font-semibold tracking-wide text-slate-300 uppercase">
              Channel ID
            </span>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  void handleCopyPlaylistPageLink();
                }}
                className="rounded-md border border-slate-500/80 bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-sky-400 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={!playableUrl.trim() && !urlInput.trim()}
              >
                Copy Playlist URL
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCopyChannelPageLink();
                }}
                className="rounded-md border border-slate-500/80 bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-sky-400 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={!selectedChannelId.trim()}
              >
                Copy Channel URL
              </button>
            </div>
          </div>
          <div className="relative">
            <select
              value={selectedChannelId}
              onChange={(event) => handleChannelChange(event.target.value)}
              className="w-full appearance-none rounded-md border border-slate-600/80 bg-slate-950 text-slate-100 px-3 pr-10 py-3 text-sm shadow-[0_2px_6px_rgba(2,6,23,0.35)] outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-500/35 disabled:cursor-not-allowed disabled:opacity-70 disabled:bg-slate-900"
              style={{ colorScheme: "dark" }}
              disabled={channelsLoading || channels.length === 0}
            >
              {channels.length === 0 && (
                <option value="" style={selectOptionStyle}>
                  {channelsLoading ? "Loading channel ids..." : "No channel ids available"}
                </option>
              )}
              {channels.map((channel) => (
                <option
                  key={channel.id}
                  value={channel.id}
                  style={selectOptionStyle}
                  disabled={!hasLikelyValidToken(channel)}
                >
                  {buildChannelOptionLabel(channel)}
                  {!hasLikelyValidToken(channel) ? " (expired)" : ""}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-300 text-xs">
              ▼
            </span>
          </div>
        </label>

        {copyChannelLinkStatus && (
          <p
            className={`text-xs leading-tight ${
              copyChannelLinkStatus.type === "success" ? "text-emerald-300" : "text-amber-300"
            }`}
          >
            {copyChannelLinkStatus.message}
          </p>
        )}

        <p className="text-xs leading-tight text-slate-400">
          Selecting a channel starts playback via local proxy. Expired channels are disabled and auto-refresh.
        </p>

        {preferDirectChannelStream && (
          <p className="text-xs leading-tight text-slate-400">
            Deployment mode detected: using direct upstream stream URLs for better compatibility.
          </p>
        )}

        {channelsError && <p className="text-xs leading-tight text-amber-300">{channelsError}</p>}

        <details className="rounded-xl border border-slate-700/70 bg-slate-900/40 px-4 py-2.5">
          <summary className="cursor-pointer select-none text-sm font-semibold text-slate-200">
            Advanced Fields
          </summary>

          <div className="mt-2 space-y-2">
            <label className="block">
              <span className="block text-sm font-medium mb-1">Widevine License URL (optional)</span>
              <input
                type="url"
                value={licenseInput}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  setLicenseInput(nextValue);
                  setLicenseUrl(nextValue.trim());
                }}
                className="w-full rounded-md border border-white/20 bg-black/30 px-3 py-2 text-sm"
                placeholder="https://license.example.com/widevine"
              />
            </label>

            <label className="block">
              <span className="block text-sm font-medium mb-1">Auth Cookie / Token (optional)</span>
              <input
                type="password"
                value={authCookieInput}
                onChange={(event) => {
                  setAuthCookieInput(event.target.value);
                  setHidePresetValues(false);
                }}
                className="w-full rounded-md border border-white/20 bg-black/30 px-3 py-2 text-sm"
                name="player-auth-token"
                autoComplete="new-password"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                placeholder={
                  hidePresetValues
                    ? "Using selected channel token (hidden)"
                    : "__hdnea__=..."
                }
              />
              <p className="mt-1 text-xs text-slate-400">
                Manual token is applied only when you click Apply Advanced Fields.
              </p>
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-sm font-medium mb-1">ClearKey KID (optional)</span>
                <input
                  type="password"
                  value={clearKeyIdInput}
                  onChange={(event) => {
                    setClearKeyIdInput(event.target.value);
                    setHidePresetValues(false);
                  }}
                  className="w-full rounded-md border border-white/20 bg-black/30 px-3 py-2 text-sm"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={
                    hidePresetValues
                      ? "Using selected channel KID (hidden)"
                      : "hex keyId"
                  }
                />
              </label>

              <label className="block">
                <span className="block text-sm font-medium mb-1">ClearKey KEY (optional)</span>
                <input
                  type="password"
                  value={clearKeyInput}
                  onChange={(event) => {
                    setClearKeyInput(event.target.value);
                    setHidePresetValues(false);
                  }}
                  className="w-full rounded-md border border-white/20 bg-black/30 px-3 py-2 text-sm"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={
                    hidePresetValues
                      ? "Using selected channel key (hidden)"
                      : "hex key"
                  }
                />
              </label>
            </div>

            <button
              type="submit"
              className="rounded-md bg-sky-500 hover:bg-sky-400 text-black font-semibold px-4 py-2 text-sm transition"
            >
              Apply Advanced Fields
            </button>
          </div>
        </details>
      </form>

      {normalized && (
        <p className="mb-1 text-xs leading-tight text-amber-300 text-center max-w-3xl">
          Converted .dash segment URL to .mpd manifest for continuous playback.
        </p>
      )}

      <p className="mb-2 text-sm leading-snug text-gray-400 text-center max-w-3xl">
        {selectedChannelId
          ? "Active channel stream is routed through a local proxy path."
          : "Select a channel or provide a custom stream URL."}
      </p>

      {!isDash && !isLocalPlayerStreamUrl(playableUrlWithSource) &&
        (shouldBypassMediaProxy ? (
          <p className="mb-2 text-xs leading-snug text-emerald-300 text-center max-w-3xl">
            Progressive media URL detected. Playing directly for faster buffering.
          </p>
        ) : (
          <p className="mb-2 text-xs leading-snug text-gray-400 text-center max-w-3xl">
            Streaming through local proxy for better compatibility.
          </p>
        ))}

      {isDash && !licenseUrl && (
        <p className="mb-2 text-xs leading-snug text-amber-300 text-center max-w-3xl">
          DASH manifest detected. If this stream is encrypted, use Widevine license URL or ClearKey KID/KEY.
        </p>
      )}

      {isDash && !authCookie && !isLocalPlayerStreamUrl(playableUrl) && (
        <p className="mb-2 text-xs leading-snug text-amber-300 text-center max-w-3xl">
          No auth cookie set. For tokenized MPD streams, provide __hdnea__ (or equivalent) and reload.
        </p>
      )}

      {isLocalPlayerStreamUrl(playableUrl) && !authCookie && (
        <p className="mb-2 text-xs leading-snug text-amber-300 text-center max-w-3xl">
          If playback fails, channel token may be expired. Add a fresh auth token in Advanced Fields.
        </p>
      )}

      {localPlayableMissingSource && (
        <p className="mb-2 text-xs leading-snug text-amber-300 text-center max-w-3xl">
          This local channel link is missing source/channels query. Enter Source URL and click Use.
        </p>
      )}
    </div>
  );
}

export default function PlayerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center p-4 md:p-6 text-sm text-slate-300">
          Loading player...
        </div>
      }
    >
      <PlayerPageContent />
    </Suspense>
  );
}
