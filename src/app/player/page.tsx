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
    const rawTokenExpiryEpoch = record.tokenExpiryEpoch;
    const tokenExpiryEpoch =
      typeof rawTokenExpiryEpoch === "number" && Number.isFinite(rawTokenExpiryEpoch)
        ? rawTokenExpiryEpoch
        : null;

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

function toMediaProxyUrl(rawUrl: string): string {
  return `/api/media?url=${encodeURIComponent(rawUrl)}`;
}

function isLocalPlayerStreamUrl(rawUrl: string): boolean {
  return rawUrl.startsWith("/api/player/stream/");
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
  return channel.tokenExpiryEpoch > nowEpoch + 30;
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

function PlayerPageContent() {
  const searchParams = useSearchParams();

  const channelsApiUrl = "/api/player/channels";

  const {
    initialStreamUrl,
    initialLicenseUrl,
    initialAuthCookie,
    initialClearKeyId,
    initialClearKey,
    requestedChannelId,
    hasExplicitUrl,
    normalized: normalizedOnLoad,
  } = useMemo(() => {
    const fromQuery = searchParams.get("url")?.trim();
    const resolved = fromQuery || "";
    const normalizedResult = normalizePlayableUrl(resolved);
    const fromLicenseQuery = searchParams.get("license")?.trim();
    const fromIdQuery = searchParams.get("id")?.trim();

    return {
      initialStreamUrl: normalizedResult.url,
      initialLicenseUrl: fromLicenseQuery || "",
      initialAuthCookie: "",
      initialClearKeyId: "",
      initialClearKey: "",
      requestedChannelId: fromIdQuery || "",
      hasExplicitUrl: Boolean(fromQuery),
      normalized: normalizedResult.normalized,
    };
  }, [searchParams]);

  const [channels, setChannels] = useState<ChannelOption[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState(requestedChannelId);

  const [urlInput, setUrlInput] = useState(initialStreamUrl);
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

  const [playableUrl, setPlayableUrl] = useState(initialStreamUrl);
  const [licenseUrl, setLicenseUrl] = useState(initialLicenseUrl);
  const [authCookie, setAuthCookie] = useState(initialAuthCookie);
  const [clearKeyId, setClearKeyId] = useState(initialClearKeyId);
  const [clearKey, setClearKey] = useState(initialClearKey);
  const [normalized, setNormalized] = useState(normalizedOnLoad);
  const [isDashMode, setIsDashMode] = useState(isDashManifestUrl(initialStreamUrl));
  const [hidePresetValues, setHidePresetValues] = useState(false);
  const [playerReloadNonce, setPlayerReloadNonce] = useState(0);
  const [manualAuthOverrideEnabled, setManualAuthOverrideEnabled] = useState(false);
  const [preferDirectChannelStream, setPreferDirectChannelStream] = useState(false);
  const initialChannelSelectionDoneRef = useRef(false);
  const preferDirectChannelStreamRef = useRef(false);

  const applySelectedChannel = useCallback(
    async (channel: ChannelOption, prefetchedDetails: ChannelDetails | null = null) => {
      const shouldPreferDirect = preferDirectChannelStreamRef.current;
      const proxyStreamUrl = channel.isDash
        ? `/api/player/stream/${encodeURIComponent(channel.id)}/manifest.mpd`
        : `/api/player/stream/${encodeURIComponent(channel.id)}/playlist.m3u8`;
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
            const response = await fetch(`/api/player/channel/${encodeURIComponent(channel.id)}`);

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
        const shouldApplyInitialSelection = !initialChannelSelectionDoneRef.current;
        const detailsHint = requestedChannelId || "auto";
        const requestUrl = shouldApplyInitialSelection
          ? `${channelsApiUrl}?withChannelDetails=${encodeURIComponent(detailsHint)}`
          : channelsApiUrl;
        const response = await fetch(
          requestUrl,
          { cache: showLoading ? "force-cache" : "no-store" },
        );

        if (!response.ok) {
          throw new Error(`Failed to load channels (${response.status})`);
        }

        const payload = (await response.json()) as unknown;
        const payloadRecord = asRecord(payload);
        const normalizedChannels = normalizeChannelsResponse(payload);
        const nextPreferDirect = payloadRecord?.preferDirectStream === true;
        preferDirectChannelStreamRef.current = nextPreferDirect;
        setPreferDirectChannelStream(nextPreferDirect);
        const prefetchedDetails = normalizeChannelDetails(payloadRecord?.channelDetails);

        if (cancelled) return;

        setChannels(normalizedChannels);
        setChannelsLoading(false);

        if (normalizedChannels.length === 0) {
          setChannelsError("No channels found in channels source.");
          return;
        }

        if (shouldApplyInitialSelection) {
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
            const fallbackChannel = normalizedChannels.find(hasLikelyValidToken);
            if (fallbackChannel) {
              const fallbackDetails =
                prefetchedDetails?.id === fallbackChannel.id ? prefetchedDetails : null;
              initialChannelSelectionDoneRef.current = true;
              void applySelectedChannel(fallbackChannel, fallbackDetails);
            } else {
              setChannelsError(
                "All listed channels are currently expired. They will re-enable automatically when tokens refresh.",
              );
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
  }, [requestedChannelId, hasExplicitUrl, applySelectedChannel]);

  const handleChannelChange = (channelId: string) => {
    const selected = channels.find((channel) => channel.id === channelId);
    if (!selected) return;

    if (!hasLikelyValidToken(selected)) {
      setChannelsError(
        `Channel id ${selected.id} is currently expired. It will re-enable automatically when tokens refresh.`,
      );
      return;
    }

    setChannelsError(null);

    void applySelectedChannel(selected, null);
  };

  const loadStream = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const rawStreamUrl = urlInput.trim() || playableUrl;
    if (!rawStreamUrl) return;

    const submittedAuthCookie = authCookieInput.trim();
    const nextAuthCookie = submittedAuthCookie || authCookie;
    const nextClearKeyId = clearKeyIdInput.trim() || clearKeyId;
    const nextClearKey = clearKeyInput.trim() || clearKey;

    const normalizedResult = normalizePlayableUrl(rawStreamUrl);
    let nextIsDash = isDashManifestUrl(normalizedResult.url);

    if (isLocalPlayerStreamUrl(normalizedResult.url) && selectedChannelId) {
      const selected = channels.find((channel) => channel.id === selectedChannelId);
      if (selected) {
        nextIsDash = selected.isDash;
      }
    }

    setPlayableUrl(normalizedResult.url);
    setNormalized(normalizedResult.normalized);
    setIsDashMode(nextIsDash);
    setLicenseUrl(licenseInput.trim());
    setManualAuthOverrideEnabled(Boolean(submittedAuthCookie));
    setAuthCookie(nextAuthCookie);
    setClearKeyId(nextClearKeyId);
    setClearKey(nextClearKey);
    setHidePresetValues(false);
    setPlayerReloadNonce((current) => current + 1);
  };

  const isDash = isDashMode;
  const hasPlayableSource = Boolean(playableUrl.trim());
  const baseSourceUrl = !hasPlayableSource
    ? ""
    : isDash
      ? playableUrl
      : isLocalPlayerStreamUrl(playableUrl)
        ? playableUrl
        : toMediaProxyUrl(playableUrl);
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
        {hasPlayableSource &&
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
        <label className="block">
          <span className="block text-xs font-semibold tracking-wide text-slate-300 mb-1 uppercase">
            Channel ID
          </span>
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
              <span className="block text-sm font-medium mb-1">Stream URL</span>
              <input
                type="url"
                value={urlInput}
                onChange={(event) => {
                  setUrlInput(event.target.value);
                  setHidePresetValues(false);
                }}
                className="w-full rounded-md border border-white/20 bg-black/30 px-3 py-2 text-sm"
                placeholder={
                  hidePresetValues
                    ? "Using selected channel stream URL (hidden)"
                    : "https://example.com/index.mpd"
                }
                required={!hidePresetValues}
              />
            </label>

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
          : "Select a channel or provide a custom stream URL in Advanced Fields."}
      </p>

      {!isDash && !isLocalPlayerStreamUrl(playableUrl) && (
        <p className="mb-2 text-xs leading-snug text-gray-400 text-center max-w-3xl">
          Direct media URL detected. Streaming through local proxy for better playback compatibility.
        </p>
      )}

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
