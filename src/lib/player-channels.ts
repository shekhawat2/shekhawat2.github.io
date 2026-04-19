const CHANNELS_CACHE_TTL_MS = 30_000;
const ALLOWED_CHANNELS_SOURCE_PROTOCOLS = new Set(["http:", "https:"]);
const TOKEN_EXPIRY_MIN_VALID_EPOCH_SECONDS = 1_000_000_000;
const TOKEN_EXPIRY_MAX_VALID_EPOCH_SECONDS = 9_999_999_999;
const TOKEN_EXPIRY_MATCHER = /(?:^|[~;])exp=([^~;]+)/i;
const NUMERIC_TOKEN_EXPIRY_MATCHER = /^\d+(?:\.\d+)?$/;

export interface PlayerChannel {
  id: string;
  name: string;
  url: string;
  cookie: string;
  keyId: string;
  key: string;
  isDash: boolean;
}

export interface PublicPlayerChannel {
  id: string;
  name: string;
  isDash: boolean;
  tokenExpiryEpoch: number | null;
}

interface ChannelsCacheEntry {
  expiresAt: number;
  channels: PlayerChannel[];
}

interface PlayerChannelsFetchOptions {
  preferFresh?: boolean;
  allowStaleOnError?: boolean;
}

const channelsCache = new Map<string, ChannelsCacheEntry>();
const channelsRefreshInFlight = new Map<string, Promise<PlayerChannel[]>>();

function tryDecodeURIComponent(rawValue: string): string {
  try {
    return decodeURIComponent(rawValue);
  } catch {
    return rawValue;
  }
}

function toValidTokenExpiryEpochSeconds(rawValue: number): number | null {
  if (!Number.isFinite(rawValue)) {
    return null;
  }

  const candidateSeconds =
    rawValue >= 1_000_000_000_000 ? Math.floor(rawValue / 1000) : Math.floor(rawValue);

  if (
    candidateSeconds < TOKEN_EXPIRY_MIN_VALID_EPOCH_SECONDS ||
    candidateSeconds > TOKEN_EXPIRY_MAX_VALID_EPOCH_SECONDS
  ) {
    return null;
  }

  return candidateSeconds;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  return value as Record<string, unknown>;
}

function resolveChannelsSourceUrl(sourceUrl: string): string {
  const trimmedSourceUrl = sourceUrl.trim();
  if (!trimmedSourceUrl) {
    throw new Error("Channels source URL is required.");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmedSourceUrl);
  } catch {
    throw new Error("Invalid channels source URL.");
  }

  if (!ALLOWED_CHANNELS_SOURCE_PROTOCOLS.has(parsedUrl.protocol)) {
    throw new Error("Unsupported channels source protocol.");
  }

  return parsedUrl.toString();
}

function resolveRetryOrigin(rawAllowOrigin: string | null): string | null {
  const allowOrigin = (rawAllowOrigin || "").trim();
  if (!allowOrigin || allowOrigin === "*" || allowOrigin.toLowerCase() === "null") {
    return null;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(allowOrigin);
  } catch {
    return null;
  }

  if (!ALLOWED_CHANNELS_SOURCE_PROTOCOLS.has(parsedOrigin.protocol)) {
    return null;
  }

  return parsedOrigin.origin;
}

export function normalizePlayableUrl(rawUrl: string): { url: string; normalized: boolean } {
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

export function isDashManifestUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).pathname.toLowerCase().endsWith(".mpd");
  } catch {
    return /\.mpd(\?|$)/i.test(rawUrl);
  }
}

function normalizeChannelsResponse(payload: unknown): PlayerChannel[] {
  const rootRecord = asRecord(payload);
  const rawChannels = Array.isArray(payload)
    ? payload
    : Array.isArray(rootRecord?.channels)
      ? (rootRecord.channels as unknown[])
      : [];

  const seenIds = new Set<string>();
  const normalized: PlayerChannel[] = [];

  for (const item of rawChannels) {
    const record = asRecord(item);
    if (!record) continue;

    const id = String(record.id ?? record.channel_id ?? "").trim();
    const rawUrl = String(record.url ?? record.channel_url ?? "").trim();

    if (!id || !rawUrl || seenIds.has(id)) {
      continue;
    }

    const normalizedUrl = normalizePlayableUrl(rawUrl).url;
    const name = String(record.name ?? record.channel_name ?? id).trim() || id;
    const cookie = String(record.cookie ?? "").trim();
    const keyId = String(record.keyId ?? record.key_id ?? record.kid ?? "").trim();
    const key = String(record.key ?? "").trim();

    seenIds.add(id);
    normalized.push({
      id,
      name,
      url: normalizedUrl,
      cookie,
      keyId,
      key,
      isDash: isDashManifestUrl(normalizedUrl),
    });
  }

  return normalized;
}

export function parseCookiePair(rawCookie?: string): { name: string; value: string } | null {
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

function extractCookieExpiryEpoch(rawCookie?: string): number | null {
  if (!rawCookie) {
    return null;
  }

  const normalizedCookie = tryDecodeURIComponent(rawCookie);

  const match = normalizedCookie.match(TOKEN_EXPIRY_MATCHER);
  if (!match) {
    return null;
  }

  const rawExpiry = String(match[1] || "").trim();
  if (!rawExpiry) {
    return null;
  }

  if (NUMERIC_TOKEN_EXPIRY_MATCHER.test(rawExpiry)) {
    return toValidTokenExpiryEpochSeconds(Number(rawExpiry));
  }

  const dateParsed = Date.parse(rawExpiry);
  if (Number.isFinite(dateParsed)) {
    return toValidTokenExpiryEpochSeconds(dateParsed);
  }

  return null;
}

export function appendQueryIfMissing(urlString: string, name: string, value: string): string {
  if (urlString.includes(`${name}=`)) {
    return urlString;
  }

  const hashIndex = urlString.indexOf("#");
  const beforeHash = hashIndex >= 0 ? urlString.slice(0, hashIndex) : urlString;
  const hashPart = hashIndex >= 0 ? urlString.slice(hashIndex) : "";
  const separator = beforeHash.includes("?") ? "&" : "?";

  return `${beforeHash}${separator}${name}=${value}${hashPart}`;
}

async function fetchAndCacheChannels(sourceUrl: string): Promise<PlayerChannel[]> {
  const baseFetchOptions = {
    next: { revalidate: Math.ceil(CHANNELS_CACHE_TTL_MS / 1000) },
  };

  let response = await fetch(sourceUrl, baseFetchOptions);

  if (!response.ok && (response.status === 401 || response.status === 403)) {
    const retryOrigin = resolveRetryOrigin(response.headers.get("access-control-allow-origin"));
    if (retryOrigin) {
      response = await fetch(sourceUrl, {
        ...baseFetchOptions,
        headers: {
          Origin: retryOrigin,
          Referer: `${retryOrigin}/`,
        },
      });
    }
  }

  if (!response.ok) {
    throw new Error(`Unable to fetch channels source (${response.status}).`);
  }

  const payload = (await response.json()) as unknown;
  const channels = normalizeChannelsResponse(payload);

  channelsCache.set(sourceUrl, {
    channels,
    expiresAt: Date.now() + CHANNELS_CACHE_TTL_MS,
  });

  return channels;
}

function refreshChannels(sourceUrl: string): Promise<PlayerChannel[]> {
  const inFlight = channelsRefreshInFlight.get(sourceUrl);
  if (inFlight) {
    return inFlight;
  }

  const refreshPromise = fetchAndCacheChannels(sourceUrl).finally(() => {
    channelsRefreshInFlight.delete(sourceUrl);
  });

  channelsRefreshInFlight.set(sourceUrl, refreshPromise);
  return refreshPromise;
}

export async function getPlayerChannels(
  sourceUrl: string,
  options: PlayerChannelsFetchOptions = {},
): Promise<PlayerChannel[]> {
  const resolvedSourceUrl = resolveChannelsSourceUrl(sourceUrl);
  const now = Date.now();
  const cached = channelsCache.get(resolvedSourceUrl);
  const preferFresh = options.preferFresh === true;
  const allowStaleOnError = options.allowStaleOnError !== false;
  const hasFreshCache = Boolean(cached && cached.expiresAt > now);

  const fetchLatestChannels = async (): Promise<PlayerChannel[]> => {
    try {
      return await refreshChannels(resolvedSourceUrl);
    } catch (error) {
      if (allowStaleOnError && cached) {
        return cached.channels;
      }

      throw error;
    }
  };

  if (preferFresh) {
    return fetchLatestChannels();
  }

  if (hasFreshCache && cached) {
    return cached.channels;
  }

  return fetchLatestChannels();
}

export async function getPlayerChannelById(
  channelId: string,
  sourceUrl: string,
  options: PlayerChannelsFetchOptions = {},
): Promise<PlayerChannel | null> {
  const channels = await getPlayerChannels(sourceUrl, options);
  return channels.find((channel) => channel.id === channelId) || null;
}

export function toPublicPlayerChannel(channel: PlayerChannel): PublicPlayerChannel {
  return {
    id: channel.id,
    name: channel.name,
    isDash: channel.isDash,
    tokenExpiryEpoch: extractCookieExpiryEpoch(channel.cookie),
  };
}
