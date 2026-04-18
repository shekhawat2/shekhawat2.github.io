const DEFAULT_CHANNELS_SOURCE_URL = "https://binge-jiotv.pages.dev/data/id.json";
const CHANNELS_CACHE_TTL_MS = 30_000;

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

const channelsCache = new Map<string, ChannelsCacheEntry>();

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  return value as Record<string, unknown>;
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

  const match = rawCookie.match(/(?:^|[~;])exp=(\d+)/i);
  if (!match) {
    return null;
  }

  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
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

export async function getPlayerChannels(
  sourceUrl: string = DEFAULT_CHANNELS_SOURCE_URL,
): Promise<PlayerChannel[]> {
  const now = Date.now();
  const cached = channelsCache.get(sourceUrl);

  if (cached && cached.expiresAt > now) {
    return cached.channels;
  }

  const response = await fetch(sourceUrl, { cache: "no-store" });

  if (!response.ok) {
    throw new Error(`Unable to fetch channels source (${response.status}).`);
  }

  const payload = (await response.json()) as unknown;
  const channels = normalizeChannelsResponse(payload);

  channelsCache.set(sourceUrl, {
    channels,
    expiresAt: now + CHANNELS_CACHE_TTL_MS,
  });

  return channels;
}

export async function getPlayerChannelById(
  channelId: string,
  sourceUrl: string = DEFAULT_CHANNELS_SOURCE_URL,
): Promise<PlayerChannel | null> {
  const channels = await getPlayerChannels(sourceUrl);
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
